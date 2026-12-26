//! Settings of the AI critic: presets, intensity, engine and their validation.

use super::*;

/// Photo critiques from a local vision-language model (ADR-0016,
/// `docs/features/ai.rst`).
///
/// Stored settings from before there were several styles have no `styles`:
/// they ran `preset` for every photo (`StoredCritic`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(from = "StoredCritic")]
#[ts(export)]
pub struct CriticSettings {
    pub enabled: bool,
    /// Which model writes critiques.
    pub backend: CriticEngine,
    /// Base address of an OpenAI-compatible API (`server` backend).
    pub server: String,
    pub model: String,
    /// The main style: its ratings count in the aesthetic score, and it is
    /// the one asked for when none is named.
    pub preset: CriticPreset,
    /// What the model judges (the custom rubric); `null` uses the default
    /// rubric. For every style but `backup`, which has criteria of its own.
    pub rubric: Option<String>,
    /// Write critiques in the background, in the styles that `run`.
    pub background: bool,
    /// Every style once, in the order of `CriticPreset::ALL`.
    pub styles: Vec<CriticStyle>,
    /// The language of critiques, by BCP 47 code; `null` for that of the
    /// interface. The critic judges in English and translates its text.
    pub language: Option<String>,
    /// The background critic also translates the critiques there are; else
    /// they stay as they are until the user asks again.
    pub translate_existing: bool,
    /// How hard the background critic may use the computer.
    pub intensity: CriticIntensity,
    /// How much critiques count in the aesthetic score, 0–1.
    pub score_weight: f64,
    /// How far a RAW original's critique rating moves toward the rating it
    /// could reach after editing, 0–1; 0 turns it off.
    pub potential_weight: f64,
}

/// What the background critic does with one style.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct CriticStyle {
    pub style: CriticPreset,
    pub run: bool,
    /// The photos it critiques; rejects never are.
    pub photos: PhotoRule,
}

/// `CriticSettings` as stored or sent.
#[derive(Deserialize)]
#[serde(default)]
struct StoredCritic {
    enabled: bool,
    backend: CriticEngine,
    server: String,
    model: String,
    preset: CriticPreset,
    rubric: Option<String>,
    background: bool,
    styles: Option<Vec<CriticStyle>>,
    language: Option<String>,
    translate_existing: bool,
    intensity: CriticIntensity,
    score_weight: f64,
    potential_weight: f64,
}

impl Default for StoredCritic {
    fn default() -> Self {
        let c = CriticSettings::default();
        Self {
            enabled: c.enabled,
            backend: c.backend,
            server: c.server,
            model: c.model,
            preset: c.preset,
            rubric: c.rubric,
            background: c.background,
            styles: None,
            language: c.language,
            translate_existing: c.translate_existing,
            intensity: c.intensity,
            score_weight: c.score_weight,
            potential_weight: c.potential_weight,
        }
    }
}

impl From<StoredCritic> for CriticSettings {
    fn from(s: StoredCritic) -> Self {
        let styles = match s.styles {
            None => only(s.preset),
            Some(given) => CriticPreset::ALL
                .into_iter()
                .map(|style| {
                    given
                        .iter()
                        .find(|g| g.style == style)
                        .cloned()
                        .unwrap_or(CriticStyle {
                            style,
                            run: false,
                            photos: PhotoRule::default(),
                        })
                })
                .collect(),
        };
        Self {
            enabled: s.enabled,
            backend: s.backend,
            server: s.server,
            model: s.model,
            preset: s.preset,
            rubric: s.rubric,
            background: s.background,
            styles,
            language: s.language,
            translate_existing: s.translate_existing,
            intensity: s.intensity,
            score_weight: s.score_weight,
            potential_weight: s.potential_weight,
        }
    }
}

/// Every style, of which only `main` runs, for every photo.
fn only(main: CriticPreset) -> Vec<CriticStyle> {
    CriticPreset::ALL
        .into_iter()
        .map(|style| CriticStyle {
            style,
            run: style == main,
            photos: PhotoRule::default(),
        })
        .collect()
}

/// A style of critique: who it is written for, or what it judges
/// (`docs/features/ai.rst`).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum CriticPreset {
    /// A strict juror; the original critic.
    #[default]
    Professional,
    /// A demanding but fair coach for an enthusiast.
    Amateur,
    /// An encouraging teacher in plain language.
    Beginner,
    /// How much the photo is worth keeping for the long term, 0–10,
    /// whatever its quality.
    Backup,
}

impl CriticPreset {
    pub const ALL: [Self; 4] = [
        Self::Professional,
        Self::Amateur,
        Self::Beginner,
        Self::Backup,
    ];

    /// `ALL` with the main style first: the order critiques are listed and
    /// written in.
    pub fn main_first(main: Self) -> [Self; 4] {
        let mut styles = Self::ALL;
        styles.sort_by_key(|style| *style != main);
        styles
    }

    /// The lowest rating: a photo not worth keeping is 0.
    pub fn lowest(self) -> f32 {
        match self {
            Self::Backup => 0.0,
            _ => 1.0,
        }
    }

    /// The serialized name; part of the stored critique key, so it must not
    /// change.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Professional => "professional",
            Self::Amateur => "amateur",
            Self::Beginner => "beginner",
            Self::Backup => "backup",
        }
    }
}

/// How hard the background critic may use the computer
/// (`docs/features/ai.rst`).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum CriticIntensity {
    /// Low priority and half the processor; pauses while importing or
    /// analyzing, and on battery power.
    #[default]
    Gentle,
    /// Full speed. `when_idle` was full speed after a few minutes without
    /// using the app, which `IdleSettings` does now.
    #[serde(alias = "when_idle")]
    Full,
}

/// Where critiques come from.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum CriticEngine {
    /// The downloaded Qwen3-VL model, run by the app's helper.
    #[default]
    Builtin,
    /// A local server the user runs (Ollama, llama.cpp, LM Studio).
    Server,
}

impl Default for CriticSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            backend: CriticEngine::Builtin,
            server: crate::critic::DEFAULT_SERVER.into(),
            model: crate::critic::DEFAULT_MODEL.into(),
            preset: CriticPreset::Professional,
            rubric: None,
            background: false,
            styles: only(CriticPreset::Professional),
            language: None,
            translate_existing: false,
            intensity: CriticIntensity::Gentle,
            score_weight: 0.25,
            potential_weight: 0.15,
        }
    }
}

impl CriticSettings {
    /// Longest rubric accepted.
    pub const MAX_RUBRIC: usize = 4_000;

    /// The styles the background critic writes, and for which photos; none
    /// while it is off.
    pub fn running(&self) -> impl Iterator<Item = &CriticStyle> {
        self.styles
            .iter()
            .filter(|s| s.run && self.enabled && self.background)
    }

    /// The rubric in use.
    pub fn rubric(&self) -> &str {
        self.rubric
            .as_deref()
            .filter(|r| !r.trim().is_empty())
            .unwrap_or(crate::critic::DEFAULT_RUBRIC)
    }

    pub(super) fn validate(&self) -> Result<(), String> {
        if self.preset == CriticPreset::Backup {
            return Err(
                "The backup style cannot be the main style: it rates how much a photo is worth \
                 keeping, not how good it is. Choose another main style."
                    .into(),
            );
        }
        if !(self.server.starts_with("http://") || self.server.starts_with("https://")) {
            return Err(format!(
                "The critic's server must be an http:// or https:// address, got `{}`.",
                self.server
            ));
        }
        for style in &self.styles {
            style.photos.validate()?;
        }
        if self.model.trim().is_empty() {
            return Err("Choose a model for critiques.".into());
        }
        if !(0.0..=1.0).contains(&self.score_weight) {
            return Err(format!(
                "The critique's share of the aesthetic score must be 0–100%, got {}%.",
                (self.score_weight * 100.0).round()
            ));
        }
        if !(0.0..=1.0).contains(&self.potential_weight) {
            return Err(format!(
                "The RAW potential's share of the critique rating must be 0–100%, got {}%.",
                (self.potential_weight * 100.0).round()
            ));
        }
        if self
            .rubric
            .as_ref()
            .is_some_and(|r| r.chars().count() > Self::MAX_RUBRIC)
        {
            return Err(format!(
                "The rubric is too long: at most {} characters.",
                Self::MAX_RUBRIC
            ));
        }
        Ok(())
    }
}
