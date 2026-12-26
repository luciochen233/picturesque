//! The photo filters [`MemoryCatalog`] knows: those that depend on what a
//! test changes. All of them are tested against SQLite.

use picturesque_core::decision::Flag;
use picturesque_core::media::MediaFormat;
use picturesque_core::names::name_matches;
use picturesque_core::photo::Photo;

use super::MemoryCatalog;
use crate::library::PhotoQuery;

impl MemoryCatalog {
    /// The photos that match the flags, stars, best photos, formats, camera
    /// names and photo ids of `query`.
    pub(super) fn matching(&self, query: &PhotoQuery) -> Vec<Photo> {
        let decisions = self.decisions.lock().unwrap();
        let scores = self.scores.lock().unwrap();
        let series = self.series.lock().unwrap();
        let photos = self.photos.lock().unwrap();
        let matches = |p: &Photo| {
            let decision = decisions.get(&p.id).copied().unwrap_or_default();
            let auto =
                decision.flag == Flag::Unflagged && scores.get(&p.id).is_some_and(|s| s.keeper);
            // Flags and auto-picked photos match either.
            let decided = match (&query.flags, query.auto_picked == Some(true)) {
                (None, false) => true,
                (None, true) => auto,
                (Some(f), false) => f.contains(&decision.flag),
                (Some(f), true) => f.contains(&decision.flag) || auto,
            };
            let beaten = || {
                series
                    .iter()
                    .any(|s| s.members.contains(&p.id) && s.best != p.id)
            };
            let files = [p.assets.raw(), p.assets.image()];
            let format = |f| {
                let format = MediaFormat::from(f);
                files.iter().flatten().any(|a| a.format == format)
            };
            let named = |wanted: &String| {
                let camera = p.metadata.camera.as_ref();
                camera.is_some_and(|c| name_matches(&c.display_name(), wanted))
            };
            decided
                && decision.rating.stars() >= query.min_rating.unwrap_or(0)
                && !(query.best_only == Some(true) && beaten())
                && query
                    .formats
                    .as_ref()
                    .is_none_or(|formats| formats.iter().any(|f| format(*f)))
                && query.camera_name.as_ref().is_none_or(named)
                && query
                    .photo_ids
                    .as_ref()
                    .is_none_or(|ids| ids.contains(&p.id.0))
        };
        photos.iter().filter(|p| matches(p)).cloned().collect()
    }
}
