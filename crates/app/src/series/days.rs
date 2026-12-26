//! The day of every photo, worked out with the series
//! (`core::days`, ADR-0024).

use std::collections::HashMap;

use chrono::NaiveDate;
use picturesque_core::days::unit_days;
use picturesque_core::metadata::CaptureTime;
use picturesque_core::photo::PhotoId;
use picturesque_core::series::Group;

use super::SeriesService;
use crate::ports::catalog::{CatalogError, SeriesPhoto};

/// The photos that have a day, by id, with that day.
pub(super) type PhotoDays = Vec<(PhotoId, NaiveDate)>;

/// The day of every photo: of its series in `groups`, or its own without
/// one. Undated photos have the day of their series, if any.
pub(super) fn photo_days(photos: &[SeriesPhoto], groups: &[Group]) -> PhotoDays {
    let series: HashMap<PhotoId, usize> = groups
        .iter()
        .enumerate()
        .flat_map(|(unit, group)| group.photos().map(move |id| (id, unit)))
        .collect();
    let mut units: Vec<Vec<CaptureTime>> = vec![Vec::new(); groups.len()];
    let unit_of: Vec<usize> = photos
        .iter()
        .map(|p| {
            let unit = series.get(&p.id).copied().unwrap_or_else(|| {
                units.push(Vec::new());
                units.len() - 1
            });
            units[unit].extend(
                p.captured
                    .map(|local| CaptureTime::new(local, p.utc_offset)),
            );
            unit
        })
        .collect();
    let days = unit_days(&units);
    let mut out: PhotoDays = photos
        .iter()
        .zip(unit_of)
        .filter_map(|(p, unit)| Some((p.id, days[unit]?)))
        .collect();
    out.sort_unstable_by_key(|(id, _)| *id);
    out
}

impl SeriesService {
    /// Stores the days unless they are the ones stored last. Returns whether
    /// they changed.
    pub(super) fn store_days(&self, days: PhotoDays) -> Result<bool, CatalogError> {
        let mut last = self.last_days.lock().expect("days lock");
        if last.as_ref() == Some(&days) {
            return Ok(false);
        }
        self.catalog.replace_days(&days)?;
        *last = Some(days);
        Ok(true)
    }
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use chrono::{FixedOffset, NaiveDateTime};
    use picturesque_core::media::MediaFormat;
    use picturesque_core::metadata::CaptureMetadata;
    use picturesque_core::photo::{Asset, NewPhoto, PhotoAssets};

    use super::*;
    use crate::api::Api;
    use crate::ports::catalog::PhotoCatalog;
    use crate::ports::events::AppEvent;
    use crate::testing::{FakeMetadata, MemFs, TestWorld, fake_hash};

    /// Adds a photo taken at `when` (`12T23:10:00` of October 2026), with
    /// its UTC offset in hours, or an undated one.
    fn add(world: &TestWorld, when: &str, offset: Option<i32>) -> PhotoId {
        let name = format!("{when} {offset:?}.JPG");
        let local: Option<NaiveDateTime> = format!("2026-10-{when}").parse().ok();
        let offset = offset.and_then(|h| FixedOffset::east_opt(h * 3600));
        world
            .catalog
            .insert_photo(&NewPhoto {
                metadata: CaptureMetadata {
                    captured_at: local.map(|l| CaptureTime::new(l, offset)),
                    ..Default::default()
                },
                assets: PhotoAssets::new(vec![Asset {
                    format: MediaFormat::Jpeg,
                    path: PathBuf::from(&name),
                    size: 1,
                    hash: fake_hash(name.as_bytes()),
                }])
                .unwrap(),
            })
            .unwrap()
    }

    fn world() -> (TestWorld, Api) {
        let world = TestWorld::new(MemFs::new(), FakeMetadata::default());
        let api = Api::new(world.context()).unwrap();
        (world, api)
    }

    /// The stored day of the month of each photo.
    fn stored(world: &TestWorld, ids: &[PhotoId]) -> Vec<Option<u32>> {
        let days = world.catalog.days.lock().unwrap();
        ids.iter()
            .map(|id| days.get(id).map(chrono::Datelike::day))
            .collect()
    }

    fn changes(world: &TestWorld) -> usize {
        let events = world.events.0.lock().unwrap();
        events
            .iter()
            .filter(|e| matches!(e, AppEvent::SeriesChanged(_)))
            .count()
    }

    #[test]
    fn series_and_single_photos_get_days_with_the_grouping() {
        let (world, api) = world();
        let ids = [
            add(&world, "12T23:58:00", None),
            // A series: photos of the same seconds.
            add(&world, "13T00:40:00", None),
            add(&world, "13T00:40:01", None),
            add(&world, "13T09:00:00", None),
            add(&world, "undated", None),
        ];
        assert_eq!(api.recompute_series().unwrap(), 1);
        assert_eq!(
            stored(&world, &ids),
            [Some(12), Some(12), Some(12), Some(13), None]
        );
    }

    #[test]
    fn known_offsets_count() {
        let (world, api) = world();
        let ids = [
            add(&world, "12T23:50:00", Some(2)),
            add(&world, "13T00:30:00", Some(-6)),
        ];
        api.recompute_series().unwrap();
        assert_eq!(stored(&world, &ids), [Some(12), Some(13)]);
    }

    #[test]
    fn a_change_of_days_alone_is_stored_and_reported_once() {
        let (world, api) = world();
        let late = add(&world, "13T00:30:00", None);
        api.recompute_series().unwrap();
        assert_eq!(stored(&world, &[late]), [Some(13)]);
        let before = changes(&world);
        api.recompute_series().unwrap();
        assert_eq!(changes(&world), before);

        // The evening it belongs to arrives; no series changes.
        let evening = add(&world, "12T23:10:00", None);
        api.recompute_series().unwrap();
        assert_eq!(world.catalog.series.lock().unwrap().len(), 0);
        assert_eq!(stored(&world, &[evening, late]), [Some(12), Some(12)]);
        assert_eq!(changes(&world), before + 1);
    }

    #[test]
    fn an_undated_photo_is_on_the_day_of_its_series() {
        let (world, api) = world();
        let ids = [
            add(&world, "12T23:10:00", None),
            add(&world, "13T00:30:00", None),
            add(&world, "undated", None),
        ];
        world
            .catalog
            .assign_series(&[(ids[1], Some(1)), (ids[2], Some(1))])
            .unwrap();
        api.recompute_series().unwrap();
        assert_eq!(stored(&world, &ids), [Some(12); 3]);
    }
}
