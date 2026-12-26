//! Which stored critiques are current: written by the model and from the
//! rubric in use.
//!
//! The background critic asks before every critique. Telling takes reading
//! each critique, seconds in a large library, so the answers are kept.
//! Critiques only change in `CritiqueService::run`, which records them
//! here; which photos have one is looked up every time.

use std::collections::{HashMap, HashSet};
use std::sync::Mutex;

use picturesque_core::photo::PhotoId;

use super::prompt::rubric_key;
use super::{CritiqueService, ENGLISH, stored_as};
use crate::ports::catalog::{CatalogError, PhotoCatalog};
use crate::settings::{CriticPreset, CriticSettings};

/// What is known of the critiques in one style.
struct Known {
    model: String,
    rubric: String,
    /// Set when critiques lacking a translation into it are to get one.
    language: Option<&'static str>,
    /// Whether `model` wrote the photo's critique from `rubric`, and it has
    /// the translation.
    current: HashMap<PhotoId, bool>,
}

#[derive(Default)]
pub(super) struct Written(Mutex<HashMap<CriticPreset, Known>>);

impl Written {
    /// Records that `photo` has a new critique.
    pub(super) fn record(
        &self,
        photo: PhotoId,
        style: CriticPreset,
        model: &str,
        rubric: &str,
        language: &str,
    ) {
        let mut known = self.0.lock().expect("written lock");
        if let Some(known) = known.get_mut(&style) {
            let current = known.model == model
                && known.rubric == rubric
                && known.language.is_none_or(|l| l == language);
            known.current.insert(photo, current);
        }
    }

    /// Every photo with a critique in `style`, and whether it is current.
    fn of(
        &self,
        catalog: &dyn PhotoCatalog,
        style: CriticPreset,
        model: &str,
        rubric: &str,
        language: Option<&'static str>,
    ) -> Result<HashMap<PhotoId, bool>, CatalogError> {
        let analyzer = stored_as(style);
        let mut known = self.0.lock().expect("written lock");
        let stored: HashSet<PhotoId> = catalog.analyzed_photos(analyzer)?.into_iter().collect();
        if let Some(known) = known.get_mut(&style)
            && known.model == model
            && known.rubric == rubric
            && known.language == language
            && stored.iter().all(|id| known.current.contains_key(id))
        {
            // Deleted photos; their ids may be given out again.
            known.current.retain(|id, _| stored.contains(id));
            return Ok(known.current.clone());
        }
        let current: HashMap<PhotoId, bool> = catalog
            .critiques_by(analyzer, model, rubric, language)?
            .into_iter()
            .collect();
        known.insert(
            style,
            Known {
                model: model.to_owned(),
                rubric: rubric.to_owned(),
                language,
                current: current.clone(),
            },
        );
        Ok(current)
    }
}

impl CritiqueService {
    /// Every photo with a critique in `style`, and whether it is current.
    pub(super) fn written(
        &self,
        style: CriticPreset,
        settings: &CriticSettings,
    ) -> Result<HashMap<PhotoId, bool>, CatalogError> {
        let language = self.language()?.code;
        let language = (settings.translate_existing && language != ENGLISH).then_some(language);
        self.written.of(
            &*self.catalog,
            style,
            Self::model_name(settings),
            &rubric_key(style, settings.rubric()),
            language,
        )
    }
}

#[cfg(test)]
mod tests {
    use picturesque_core::media::MediaFormat;
    use picturesque_core::photo::{Asset, NewPhoto, PhotoAssets};
    use serde_json::json;

    use super::*;
    use crate::settings::CriticPreset::{Amateur, Professional};
    use crate::testing::{MemoryCatalog, fake_hash};

    #[test]
    fn knows_the_current_critiques_without_reading_them_again() {
        let catalog = MemoryCatalog::default();
        for name in ["1.JPG", "2.JPG", "3.JPG"] {
            let photo = NewPhoto {
                metadata: Default::default(),
                assets: PhotoAssets::new(vec![Asset {
                    format: MediaFormat::Jpeg,
                    path: name.into(),
                    size: 1,
                    hash: fake_hash(name.as_bytes()),
                }])
                .unwrap(),
            };
            catalog.insert_photo(&photo).unwrap();
        }
        let written = Written::default();
        let store = |photo: i64, style, model: &str| {
            let critique = json!({ "model": model, "rubric": "r", "critique": {} });
            catalog
                .store_analysis(PhotoId(photo), stored_as(style), &critique)
                .unwrap();
        };
        let of = |style, model: &str, rubric: &str| {
            let known = written.of(&catalog, style, model, rubric, None).unwrap();
            let mut known: Vec<_> = known.into_iter().map(|(id, now)| (id.0, now)).collect();
            known.sort_unstable();
            known
        };
        store(1, Professional, "m");
        store(2, Professional, "old");
        store(1, Amateur, "old");
        assert_eq!(of(Professional, "m", "r"), [(1, true), (2, false)]);
        assert_eq!(of(Amateur, "m", "r"), [(1, false)]);

        // New ones are recorded, each for its style.
        store(2, Professional, "m");
        written.record(PhotoId(2), Professional, "m", "r", "en");
        store(3, Professional, "m");
        written.record(PhotoId(3), Professional, "m", "before", "en");
        assert_eq!(
            of(Professional, "m", "r"),
            [(1, true), (2, true), (3, false)]
        );
        assert_eq!(of(Amateur, "m", "r"), [(1, false)]);

        // A photo is deleted, and its id given to another one.
        let key = (PhotoId(1), stored_as(Professional).name.to_owned());
        catalog.analysis.lock().unwrap().remove(&key);
        assert_eq!(of(Professional, "m", "r"), [(2, true), (3, false)]);
        store(1, Professional, "old");
        // Not recorded, so all are read again.
        assert_eq!(
            of(Professional, "m", "r"),
            [(1, false), (2, true), (3, true)]
        );

        // Another model or rubric in the settings.
        assert_eq!(
            of(Professional, "old", "r"),
            [(1, true), (2, false), (3, false)]
        );
        assert_eq!(
            of(Professional, "m", "new"),
            [(1, false), (2, false), (3, false)]
        );
    }
}
