//! Photo critiques from a local vision-language model (ADR-0016,
//! `docs/features/ai.rst`).
//!
//! On request, sends a photo's preview with a rubric to the built-in critic
//! (Qwen3-VL run by the `picturesque-critic` helper) or to the model server
//! from the settings, and keeps the reply (a rating, a summary, strengths
//! and weaknesses) with the photo's analysis results, together with the
//! model and a hash of the rubric: a critique by another model or rubric is
//! outdated. One without a translation into the language in use is not: it
//! stays as it is until the user asks again, or lets the background critic
//! translate it (`critic.translate_existing`). A photo has one critique per style (`CriticPreset`); only that
//! of the main style (`critic.preset`) counts in the scores. Critiques run
//! one at a time.

use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use picturesque_core::photo::{Photo, PhotoId};
use serde_json::{Value, json};

use crate::language::{Language, language};
use crate::models::{CRITIC, CRITIC_MMPROJ_FILE, CRITIC_MODEL_FILE, ModelService};
use crate::ports::catalog::{AnalyzerId, CatalogError, PhotoCatalog};
use crate::ports::critic::{Critic, CriticBackend, CriticError, CriticRequest, Throttle};
use crate::ports::inference::ProviderChoice;
use crate::ports::settings::SettingsStore;
use crate::settings::{CriticEngine, CriticPreset, CriticSettings};
use crate::thumbnails::{ImageSize, ThumbnailError, ThumbnailService};

/// Ollama's OpenAI-compatible API on this computer.
pub const DEFAULT_SERVER: &str = "http://127.0.0.1:11434/v1";
pub const DEFAULT_MODEL: &str = "qwen3-vl:4b";
/// The language the model judges in; the others are translations.
const ENGLISH: &str = "en";
/// Longest edge of the image sent: enough for composition and light, and
/// few image tokens.
pub const MAX_EDGE: u32 = 768;
/// What the built-in critic takes besides its model files (3 GB), for the
/// image, the instructions and its reply: it peaked at 4.4 GB on an M1 Max.
const CONTEXT_MEMORY: u64 = 1_500_000_000;
/// How critiques by the built-in critic are labelled and stored.
pub const BUILTIN_MODEL: &str = "Qwen3-VL 4B (built-in)";

mod status;
pub use status::{CriticStatus, SuggestedModel, suggested};

mod translation;
pub(crate) use translation::summary as stored_summary;
use translation::{TRANSLATIONS, Texts};

mod view;
pub use view::CritiqueView;

mod written;
use written::Written;

pub mod prompt;
#[cfg(test)]
use prompt::fingerprint;
pub use prompt::{Critique, DEFAULT_RUBRIC, Fixable, Issue};
use prompt::{rubric_key, system_prompt, user_prompt};

/// Where the critiques in one style are stored among the analysis results,
/// one per photo and style.
pub const fn stored_as(style: CriticPreset) -> AnalyzerId {
    AnalyzerId {
        name: match style {
            CriticPreset::Professional => "critique:professional",
            CriticPreset::Amateur => "critique:amateur",
            CriticPreset::Beginner => "critique:beginner",
            CriticPreset::Backup => "critique:backup",
        },
        version: 1,
    }
}

/// Why a critique could not be made.
#[derive(Debug)]
pub enum CritiqueError {
    Disabled,
    /// The built-in critic's model is not downloaded.
    NotDownloaded,
    NotFound(PhotoId),
    Image(String),
    Server(CriticError),
    /// The model's reply was not a critique.
    BadReply(String),
    Catalog(CatalogError),
}

impl std::fmt::Display for CritiqueError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Disabled => {
                f.write_str("Critiques are off. Turn them on in Settings → AI critic.")
            }
            Self::NotDownloaded => f.write_str(
                "The built-in critic's model is not downloaded. \
                 Download it in Settings → AI models.",
            ),
            Self::NotFound(id) => write!(f, "There is no photo {}.", id.0),
            Self::Image(e) => write!(f, "Cannot prepare the photo: {e}"),
            Self::Server(e) => write!(f, "Cannot critique the photo: {e}."),
            Self::BadReply(reply) => write!(
                f,
                "The model did not answer with a critique. Try another model. It said: {reply}"
            ),
            Self::Catalog(e) => write!(f, "{e}"),
        }
    }
}

impl From<CatalogError> for CritiqueError {
    fn from(e: CatalogError) -> Self {
        Self::Catalog(e)
    }
}

/// Whether `server` (a URL) points at this computer.
pub fn is_local(server: &str) -> bool {
    let rest = server
        .strip_prefix("http://")
        .or_else(|| server.strip_prefix("https://"))
        .unwrap_or(server);
    let authority = rest.split('/').next().unwrap_or_default();
    let authority = authority.rsplit('@').next().unwrap_or_default();
    let host = if let Some(v6) = authority.strip_prefix('[') {
        v6.split(']').next().unwrap_or_default()
    } else {
        authority.split(':').next().unwrap_or_default()
    };
    host.eq_ignore_ascii_case("localhost")
        || host
            .parse::<std::net::IpAddr>()
            .is_ok_and(|ip| ip.is_loopback())
}

pub struct CritiqueService {
    catalog: Arc<dyn PhotoCatalog>,
    settings: Arc<dyn SettingsStore>,
    thumbnails: Arc<ThumbnailService>,
    models: Arc<ModelService>,
    critic: Arc<dyn Critic>,
    /// Held while a critique runs.
    busy: Mutex<()>,
    /// Critiques the user asked for that are waiting or running.
    interactive: AtomicUsize,
    /// Whether a background critique is running.
    background_running: AtomicBool,
    /// Which stored critiques are current.
    written: Written,
}

/// Counts a user's critique as waiting while it lives.
struct Waiting<'a>(&'a AtomicUsize);

impl<'a> Waiting<'a> {
    fn new(count: &'a AtomicUsize) -> Self {
        count.fetch_add(1, Ordering::AcqRel);
        Self(count)
    }
}

impl Drop for Waiting<'_> {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::AcqRel);
    }
}

impl std::fmt::Debug for CritiqueService {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("CritiqueService").finish_non_exhaustive()
    }
}

impl CritiqueService {
    pub fn new(
        catalog: Arc<dyn PhotoCatalog>,
        settings: Arc<dyn SettingsStore>,
        thumbnails: Arc<ThumbnailService>,
        models: Arc<ModelService>,
        critic: Arc<dyn Critic>,
    ) -> Self {
        Self {
            catalog,
            settings,
            thumbnails,
            models,
            critic,
            busy: Mutex::new(()),
            interactive: AtomicUsize::new(0),
            background_running: AtomicBool::new(false),
            written: Written::default(),
        }
    }

    /// Pretends a background critique is running (tests).
    #[cfg(test)]
    pub(crate) fn mark_background_running(&self) {
        self.background_running.store(true, Ordering::Release);
    }

    fn settings(&self) -> Result<CriticSettings, CatalogError> {
        Ok(self.settings.load_settings()?.critic)
    }

    /// The language critiques are written in.
    pub(crate) fn language(&self) -> Result<&'static Language, CatalogError> {
        let settings = self.settings.load_settings()?;
        let code = settings.critic.language.as_ref();
        Ok(language(code.unwrap_or(&settings.language)))
    }

    /// The model critiques are written by, as shown and stored.
    pub(crate) fn model_name(settings: &CriticSettings) -> &str {
        match settings.backend {
            CriticEngine::Builtin => BUILTIN_MODEL,
            CriticEngine::Server => &settings.model,
        }
    }

    /// The stored critiques of a photo, at most one per style: the main style
    /// first, then in the order of `CriticPreset::ALL`. `outdated` when
    /// another model or rubric than the current settings wrote it.
    pub fn stored(&self, id: PhotoId) -> Result<Vec<CritiqueView>, CritiqueError> {
        let settings = self.settings()?;
        let language = self.language()?.code;
        let results = self.catalog.analysis(id)?;
        Ok(CriticPreset::main_first(settings.preset)
            .into_iter()
            .filter_map(|style| CritiqueView::stored(&results, style, &settings, language))
            .collect())
    }

    /// The stored critique in one style, if any.
    pub fn cached(
        &self,
        id: PhotoId,
        style: CriticPreset,
    ) -> Result<Option<CritiqueView>, CritiqueError> {
        let settings = self.settings()?;
        let language = self.language()?.code;
        let results = self.catalog.analysis(id)?;
        Ok(CritiqueView::stored(&results, style, &settings, language))
    }

    /// Critiques a photo in `style` (the main one with `None`), or returns
    /// the stored critique unless `refresh`. Takes precedence over the
    /// background critic, interrupting it.
    pub fn critique(
        &self,
        id: PhotoId,
        style: Option<CriticPreset>,
        refresh: bool,
    ) -> Result<CritiqueView, CritiqueError> {
        let settings = self.settings()?;
        if !settings.enabled {
            return Err(CritiqueError::Disabled);
        }
        let style = style.unwrap_or(settings.preset);
        if !refresh
            && let Some(view) = self.cached(id, style)?
            && !view.outdated
        {
            return Ok(view);
        }
        let _waiting = Waiting::new(&self.interactive);
        self.interrupt_background();
        let _busy = self.busy.lock().expect("critic lock");
        self.run(id, style, &settings, None)
    }

    /// Ends the background critique that is running, if any (shutdown).
    pub fn interrupt_background(&self) {
        if self.background_running.load(Ordering::Acquire) {
            self.critic.interrupt();
        }
    }

    /// Memory the critic's model takes, in bytes; `None` for a server,
    /// which takes care of its own.
    pub fn memory_needed(&self) -> Result<Option<u64>, CatalogError> {
        Ok(match self.settings()?.backend {
            CriticEngine::Builtin => self.models.size(CRITIC).map(|size| size + CONTEXT_MEMORY),
            CriticEngine::Server => None,
        })
    }

    /// Lets go of the app's other models before background critiques, so
    /// that one kind of model is in memory at a time.
    pub fn make_room(&self) {
        self.models.release_loaded();
    }

    /// Gives back the memory of the critic's model when the background
    /// critic stops for a while.
    pub fn release_model(&self) {
        self.critic.release();
    }

    /// Critiques a photo in one style for the background critic, unless the
    /// user is waiting for a critique; `Ok(None)` when it gave way (or was
    /// interrupted) and should be tried again later.
    pub fn critique_in_background(
        &self,
        id: PhotoId,
        style: CriticPreset,
        throttle: Throttle,
    ) -> Result<Option<CritiqueView>, CritiqueError> {
        let settings = self.settings()?;
        if !settings.enabled {
            return Err(CritiqueError::Disabled);
        }
        let _busy = self.busy.lock().expect("critic lock");
        self.background_running.store(true, Ordering::Release);
        let result = if self.interactive.load(Ordering::Acquire) > 0 {
            Ok(None)
        } else {
            match self.run(id, style, &settings, Some(throttle)) {
                Ok(view) => Ok(Some(view)),
                Err(CritiqueError::Server(CriticError::Interrupted)) => Ok(None),
                Err(e) => Err(e),
            }
        };
        self.background_running.store(false, Ordering::Release);
        result
    }

    /// Writes the critique of a photo, in English and in the language in use.
    /// In the background, one that only lacks the translation is not judged
    /// again.
    fn run(
        &self,
        id: PhotoId,
        style: CriticPreset,
        settings: &CriticSettings,
        background: Option<Throttle>,
    ) -> Result<CritiqueView, CritiqueError> {
        let photo = self.catalog.photo(id)?.ok_or(CritiqueError::NotFound(id))?;
        let files = match settings.backend {
            CriticEngine::Builtin => Some(
                self.models
                    .files(CRITIC)
                    .ok_or(CritiqueError::NotDownloaded)?,
            ),
            CriticEngine::Server => None,
        };
        let gpu = self.settings.load_settings()?.ai.provider != ProviderChoice::Cpu;
        let backend = match &files {
            Some(files) => CriticBackend::Builtin {
                model: &files[CRITIC_MODEL_FILE],
                mmproj: &files[CRITIC_MMPROJ_FILE],
                gpu,
            },
            None => CriticBackend::Server {
                url: &settings.server,
                model: &settings.model,
            },
        };
        let current = match background {
            Some(_) => view::current(&self.catalog.analysis(id)?, style, settings).cloned(),
            None => None,
        };
        let judged = current.is_none();
        let mut stored = match current {
            Some(stored) => stored,
            None => self.judge(&photo, style, settings, backend, background)?,
        };
        let language = self.language()?;
        if language.code != ENGLISH {
            match self.translate(&stored, language, backend, background) {
                Ok(texts) => stored[TRANSLATIONS][language.code] = json!(texts),
                // Better in English than not at all. In the background the
                // failure counts, or it would be tried again at once.
                Err(e @ CritiqueError::BadReply(_)) if background.is_some() => {
                    if judged {
                        self.keep(id, style, settings, &stored, language.code)?;
                    }
                    return Err(e);
                }
                Err(e) if background.is_some() => return Err(e),
                Err(_) => {}
            }
        }
        self.keep(id, style, settings, &stored, language.code)
    }

    /// Stores a critique; how it reads in `language`.
    fn keep(
        &self,
        id: PhotoId,
        style: CriticPreset,
        settings: &CriticSettings,
        stored: &Value,
        language: &str,
    ) -> Result<CritiqueView, CritiqueError> {
        self.catalog.store_analysis(id, stored_as(style), stored)?;
        let view = CritiqueView::of(stored, style, settings, language)
            .ok_or_else(|| CritiqueError::BadReply(String::new()))?;
        let rubric = rubric_key(style, settings.rubric());
        self.written
            .record(id, style, &view.model, &rubric, &view.language);
        Ok(view)
    }

    /// Asks the model about the photo; what is stored of the reply.
    fn judge(
        &self,
        photo: &Photo,
        style: CriticPreset,
        settings: &CriticSettings,
        backend: CriticBackend<'_>,
        background: Option<Throttle>,
    ) -> Result<Value, CritiqueError> {
        let view = self
            .thumbnails
            .pair_view()
            .map_err(thumbnail_error(photo.id))?;
        let image = self
            .thumbnails
            .image(photo.id, ImageSize::Preview, view)
            .map_err(thumbnail_error(photo.id))?;
        let rubric = settings.rubric();
        let reply = self
            .critic
            .ask(&CriticRequest {
                backend,
                background,
                system: &system_prompt(style, rubric),
                prompt: &user_prompt(style, photo),
                image: Some(&image),
                max_edge: MAX_EDGE,
                schema: &Critique::schema(style),
            })
            .map_err(CritiqueError::Server)?;
        let mut critique = Critique::parse(style, &reply).ok_or_else(|| bad_reply(&reply))?;
        critique.check_against(&photo.metadata);
        Ok(json!({
            "model": Self::model_name(settings),
            "rubric": rubric_key(style, rubric),
            "critique": critique,
        }))
    }

    /// Asks the model to translate a stored critique.
    fn translate(
        &self,
        stored: &Value,
        language: &Language,
        backend: CriticBackend<'_>,
        background: Option<Throttle>,
    ) -> Result<Texts, CritiqueError> {
        let critique: Critique = serde_json::from_value(stored["critique"].clone())
            .map_err(|e| CritiqueError::BadReply(e.to_string()))?;
        let texts = Texts::of(&critique);
        let reply = self
            .critic
            .ask(&CriticRequest {
                backend,
                background,
                system: &translation::instructions(language),
                prompt: &texts.prompt(),
                image: None,
                max_edge: MAX_EDGE,
                schema: &texts.schema(),
            })
            .map_err(CritiqueError::Server)?;
        texts.parse(&reply).ok_or_else(|| bad_reply(&reply))
    }
}

fn bad_reply(reply: &str) -> CritiqueError {
    CritiqueError::BadReply(reply.chars().take(200).collect())
}

fn thumbnail_error(id: PhotoId) -> impl Fn(ThumbnailError) -> CritiqueError {
    move |e| match e {
        ThumbnailError::NotFound(_) => CritiqueError::NotFound(id),
        other => CritiqueError::Image(other.to_string()),
    }
}

pub mod background;

#[cfg(test)]
mod style_tests;
#[cfg(test)]
mod tests;
