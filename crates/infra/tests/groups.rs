//! `photo_groups` against `query_photos`, and series made by hand, on
//! SQLite.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Arc;

use chrono::{NaiveDate, NaiveDateTime};
use picturesque_app::analysis::similarity::SimilarityAnalyzer;
use picturesque_app::library::{PhotoGroup, PhotoQuery, PhotoSort, PhotoSummary};
use picturesque_app::ports::catalog::PhotoCatalog;
use picturesque_app::ports::events::{AppEvent, EventSink};
use picturesque_app::ports::settings::SettingsStore;
use picturesque_app::series::{SeriesAssignment, SeriesService};
use picturesque_app::settings::{SeriesGrouping, Settings};
use picturesque_core::decision::{Decision, Flag};
use picturesque_core::hash::ContentHash;
use picturesque_core::media::MediaFormat;
use picturesque_core::metadata::{CaptureMetadata, CaptureTime};
use picturesque_core::photo::{Asset, NewPhoto, PhotoAssets, PhotoId};
use picturesque_core::similarity::{Hash64, Signature};
use picturesque_infra::catalog::SqliteCatalog;

struct Silent;

impl EventSink for Silent {
    fn emit(&self, _event: &AppEvent) {}
}

fn midnight() -> NaiveDateTime {
    NaiveDate::from_ymd_opt(2026, 10, 12)
        .unwrap()
        .and_hms_opt(23, 50, 0)
        .unwrap()
}

/// Photo `n` (its id), `ms` milliseconds after 23:50, or undated.
fn insert(catalog: &SqliteCatalog, n: i64, ms: Option<i64>, scene: u64) {
    let mut hash = [0u8; 32];
    hash[..8].copy_from_slice(&n.to_le_bytes());
    let id = catalog
        .insert_photo(&NewPhoto {
            metadata: CaptureMetadata {
                captured_at: ms.map(|ms| {
                    CaptureTime::new(midnight() + chrono::Duration::milliseconds(ms), None)
                }),
                ..Default::default()
            },
            assets: PhotoAssets::new(vec![Asset {
                format: MediaFormat::Jpeg,
                path: PathBuf::from(format!("{n}.JPG")),
                size: 1,
                hash: ContentHash::from_bytes(hash),
            }])
            .unwrap(),
        })
        .unwrap();
    assert_eq!(id, PhotoId(n));
    let signature = serde_json::to_value(Signature {
        phash: Hash64(scene.wrapping_mul(0x9e37_79b9_7f4a_7c15)),
    })
    .unwrap();
    catalog
        .store_analysis(id, SimilarityAnalyzer::ID, &signature)
        .unwrap();
}

/// Bursts, single photos and undated ones over midnight.
fn library() -> (Arc<SqliteCatalog>, SeriesService) {
    let catalog = Arc::new(SqliteCatalog::open_in_memory().unwrap());
    let mut ms = 0;
    for n in 1..=120i64 {
        // Every seventh photo ends a burst with a pause of up to 3 minutes;
        // every fifth burst is of single photos.
        let burst = n / 7;
        ms += if n % 7 == 0 || burst % 5 == 2 {
            20_000 + (n * 37 % 160) * 1_000
        } else {
            100 + n % 3 * 450
        };
        let dated = n % 13 != 0;
        let scene = if burst % 5 == 2 { n } else { burst } as u64;
        insert(&catalog, n, dated.then_some(ms), scene);
        if n % 4 == 0 {
            let flag = if n % 8 == 0 { Flag::Pick } else { Flag::Reject };
            catalog
                .set_decision(
                    PhotoId(n),
                    Decision {
                        flag,
                        ..Default::default()
                    },
                )
                .unwrap();
        }
    }
    let service = SeriesService::new(catalog.clone(), catalog.clone(), Arc::new(Silent));
    service.recompute().unwrap();
    (catalog, service)
}

/// Every matching photo, read in small pages.
fn paged(catalog: &SqliteCatalog, query: &PhotoQuery) -> (Vec<PhotoSummary>, usize) {
    let mut photos = Vec::new();
    let mut cursor = None;
    loop {
        let page = catalog
            .query(&PhotoQuery {
                cursor,
                limit: Some(7),
                ..query.clone()
            })
            .unwrap();
        photos.extend(page.photos);
        cursor = page.next_cursor;
        if cursor.is_none() {
            return (photos, page.total);
        }
    }
}

/// The runs of the paged photos: (series, day, count, size).
type Run = (Option<i64>, Option<String>, u32, u32);

fn expected(catalog: &SqliteCatalog, photos: &[PhotoSummary]) -> Vec<Run> {
    let mut runs: Vec<Run> = Vec::new();
    for p in photos {
        let day = match p.series_id {
            // A series is in the day section it starts in.
            Some(_) => catalog
                .series_of(PhotoId(p.id))
                .unwrap()
                .unwrap()
                .group_start
                .map(|t| t.format("%Y-%m-%d").to_string()),
            None => p.day.clone(),
        };
        match runs.last_mut() {
            Some(run) if run.0 == p.series_id && run.1 == day => run.2 += 1,
            _ => runs.push((p.series_id, day, 1, p.series_size)),
        }
        let last = runs.last_mut().unwrap();
        if last.0.is_none() {
            last.3 = last.2;
        }
    }
    runs
}

fn check(catalog: &SqliteCatalog, what: &str) {
    let filters = [
        ("all", PhotoQuery::default()),
        (
            "stacked",
            PhotoQuery {
                collapse_series: Some(true),
                ..Default::default()
            },
        ),
        (
            "not rejected",
            PhotoQuery {
                flags: Some(vec![Flag::Pick, Flag::Unflagged]),
                ..Default::default()
            },
        ),
        (
            "picks, stacked",
            PhotoQuery {
                flags: Some(vec![Flag::Pick]),
                collapse_series: Some(true),
                ..Default::default()
            },
        ),
        (
            "nothing",
            PhotoQuery {
                from: Some("2030-01-01".into()),
                ..Default::default()
            },
        ),
    ];
    for (filter, query) in filters {
        for sort in [
            None,
            Some(PhotoSort::CapturedDesc),
            Some(PhotoSort::CapturedAsc),
        ] {
            let query = PhotoQuery {
                sort,
                ..query.clone()
            };
            let name = format!("{what}, {filter}, {sort:?}");
            let (photos, total) = paged(catalog, &query);
            assert_eq!(photos.len(), total, "{name}");
            let groups = catalog.groups(&query).unwrap();
            let runs: Vec<Run> = groups
                .iter()
                .map(|g| (g.series_id, g.day.clone(), g.count, g.size))
                .collect();
            assert_eq!(runs, expected(catalog, &photos), "{name}");
            // Every series is one run.
            let mut series: Vec<i64> = groups.iter().filter_map(|g| g.series_id).collect();
            series.sort_unstable();
            let count = series.len();
            series.dedup();
            assert_eq!(series.len(), count, "{name}");
            // Totals and day sections agree with the facets.
            let sum: u32 = groups.iter().map(|g| g.count).sum();
            assert_eq!(sum as usize, total, "{name}");
            let mut days: BTreeMap<String, usize> = BTreeMap::new();
            for g in &groups {
                if let Some(day) = &g.day {
                    *days.entry(day.clone()).or_default() += g.count as usize;
                }
            }
            let facets = catalog.facets(Some(&query)).unwrap();
            let sections: BTreeMap<String, usize> = facets
                .days
                .into_iter()
                .map(|d| (d.value, d.count))
                .collect();
            assert_eq!(days, sections, "{name}");
            for g in &groups {
                check_details(catalog, g, &name);
            }
        }
    }
}

fn check_details(catalog: &SqliteCatalog, g: &PhotoGroup, name: &str) {
    let Some(series) = g.series_id else {
        assert_eq!((g.likeliness, g.edited, &g.start), (None, false, &None));
        return;
    };
    let stored = catalog.series_of(PhotoId(series)).unwrap().unwrap();
    assert_eq!(g.likeliness, stored.likeliness, "{name}");
    assert_eq!(g.edited, stored.edited, "{name}");
    assert_eq!(
        g.start
            .as_deref()
            .map(|s| s.parse::<NaiveDateTime>().unwrap()),
        stored.group_start,
        "{name}"
    );
}

fn ids(range: impl IntoIterator<Item = i64>) -> Vec<PhotoId> {
    range.into_iter().map(PhotoId).collect()
}

#[test]
fn groups_are_the_runs_of_the_paged_timeline() {
    let (catalog, service) = library();
    check(&catalog, "automatic");
    assert!(service.stored_series().len() > 5);

    // Two series apart in time with others between them.
    service.merge(&ids([1, 60])).unwrap();
    check(&catalog, "merged over others");
    // Undated photos in a dated series, and undated ones alone, across
    // other undated photos.
    service.merge(&ids([22, 13])).unwrap();
    service.merge(&ids([26, 104])).unwrap();
    check(&catalog, "with undated photos");
    let undated = catalog.series_of(PhotoId(26)).unwrap().unwrap();
    assert_eq!(undated.group_start, None);
    assert_eq!(undated.group_members, ids([26, 104]));
    // Photos of two series that alternate in time.
    let woven: Vec<SeriesAssignment> = (100..=112)
        .filter(|n| n % 13 != 0)
        .map(|n| SeriesAssignment {
            photo_id: n,
            group: Some(90 + n % 2),
        })
        .collect();
    service.assign(&woven).unwrap();
    check(&catalog, "alternating");
    service.split(PhotoId(1), None).unwrap();
    check(&catalog, "split");

    let mut settings: Settings = catalog.load_settings().unwrap();
    settings.series.grouping = SeriesGrouping::Pause;
    catalog.save_settings(&settings).unwrap();
    service.recompute().unwrap();
    check(&catalog, "pause");
}

#[test]
fn groups_need_a_sort_by_capture_time() {
    let (catalog, _) = library();
    for sort in [PhotoSort::ImportedDesc, PhotoSort::QualityDesc] {
        let query = PhotoQuery {
            sort: Some(sort),
            ..Default::default()
        };
        assert!(catalog.groups(&query).is_err());
    }
}

#[test]
fn the_photos_of_a_series_are_listed_in_its_order() {
    let (catalog, service) = library();
    // Whole seconds next to fractions, and an undated photo.
    insert(&catalog, 121, Some(50_000_000), 1);
    insert(&catalog, 122, Some(50_000_250), 1);
    insert(&catalog, 123, Some(50_000_500), 1);
    insert(&catalog, 124, None, 1);
    service.recompute().unwrap();
    let merged = service.merge(&ids([122, 124])).unwrap();
    let order = &merged.series[0].photo_ids;
    assert_eq!(order, &[121, 122, 123, 124]);
    let view = service.view(PhotoId(123)).unwrap();
    assert_eq!(&view.photo_ids, order);
    let (photos, _) = paged(&catalog, &PhotoQuery::default());
    let listed: Vec<i64> = photos
        .iter()
        .filter(|p| p.series_id == Some(121))
        .map(|p| p.id)
        .collect();
    assert_eq!(&listed, order);
}

#[test]
fn hand_made_series_are_kept_and_go_with_their_photos() {
    let (catalog, service) = library();
    let result = service.merge(&ids([1, 60])).unwrap();
    let assigned = catalog.series_assignments().unwrap();
    assert_eq!(assigned.len(), result.after.len());
    assert!(assigned.iter().all(|(_, key)| *key == 1));

    // Another start of the app.
    let service = SeriesService::new(catalog.clone(), catalog.clone(), Arc::new(Silent));
    service.recompute().unwrap();
    let view = service.view(PhotoId(1)).unwrap();
    assert!(view.edited);
    assert!(view.photo_ids.contains(&60));
    // New keys go on from the stored ones.
    let next = service.split(PhotoId(1), Some(PhotoId(60))).unwrap();
    assert_eq!(next.after[0].group, Some(2));

    catalog.remove_photo(PhotoId(1)).unwrap();
    let left = catalog.series_assignments().unwrap();
    assert_eq!(left.len(), assigned.len() - 1);
    // An unknown photo fails as a whole.
    let bad = [(PhotoId(2), Some(9)), (PhotoId(999), Some(9))];
    assert!(catalog.assign_series(&bad).is_err());
    assert_eq!(catalog.series_assignments().unwrap(), left);
}
