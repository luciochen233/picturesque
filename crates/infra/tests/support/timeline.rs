//! A library to page through, and what its days must always agree on.

use std::collections::BTreeSet;
use std::path::PathBuf;

use picturesque_app::analysis::similarity::SimilarityAnalyzer;
use picturesque_app::library::{PhotoQuery, PhotoSort, PhotoSummary};
use picturesque_app::ports::catalog::PhotoCatalog;
use picturesque_app::ports::events::{AppEvent, EventSink};
use picturesque_core::decision::Flag;
use picturesque_core::hash::ContentHash;
use picturesque_core::media::MediaFormat;
use picturesque_core::metadata::{CaptureMetadata, CaptureTime};
use picturesque_core::photo::{Asset, NewPhoto, PhotoAssets, PhotoId};
use picturesque_core::similarity::{Hash64, Signature};
use picturesque_infra::catalog::SqliteCatalog;

pub struct Silent;

impl EventSink for Silent {
    fn emit(&self, _event: &AppEvent) {}
}

/// Adds photo `n` (its id); photos of one `scene` look alike.
pub fn insert(catalog: &SqliteCatalog, n: i64, captured_at: Option<CaptureTime>, scene: u64) {
    let mut hash = [0u8; 32];
    hash[..8].copy_from_slice(&n.to_le_bytes());
    let id = catalog
        .insert_photo(&NewPhoto {
            metadata: CaptureMetadata {
                captured_at,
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

/// Every matching photo, read in small pages.
pub fn paged(catalog: &SqliteCatalog, query: &PhotoQuery) -> (Vec<PhotoSummary>, usize) {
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

/// The timeline's day sections: the days in the order they come, with the
/// photos of each.
fn sections(photos: &[PhotoSummary]) -> Vec<(Option<String>, usize)> {
    let mut sections: Vec<(Option<String>, usize)> = Vec::new();
    for p in photos {
        match sections.last_mut() {
            Some((day, count)) if *day == p.day => *count += 1,
            _ => sections.push((p.day.clone(), 1)),
        }
    }
    sections
}

/// Checks that the pages, the day sections, the calendar and the filter by
/// day agree for `query`, in both directions of time, `flat` and not.
pub fn check_days(catalog: &SqliteCatalog, query: &PhotoQuery, name: &str) {
    let ids = |photos: &[PhotoSummary]| photos.iter().map(|p| p.id).collect::<BTreeSet<i64>>();
    let (all, _) = paged(catalog, query);
    let calendar = catalog.calendar_days(query).unwrap();
    for (sort, flat) in [
        (PhotoSort::CapturedDesc, None),
        (PhotoSort::CapturedAsc, None),
        (PhotoSort::CapturedDesc, Some(true)),
        (PhotoSort::CapturedAsc, Some(true)),
    ] {
        let name = format!("{name}, {sort:?}, flat {flat:?}");
        let query = PhotoQuery {
            sort: Some(sort),
            flat,
            ..query.clone()
        };
        let (photos, total) = paged(catalog, &query);
        assert_eq!(photos.len(), total, "{name}");
        assert_eq!(ids(&photos), ids(&all), "{name}");

        // One section per day, as counted by the facets and the calendar;
        // photos without a day come last.
        let newest_first = sort == PhotoSort::CapturedDesc;
        let mut expected: Vec<(Option<String>, usize)> = calendar
            .iter()
            .map(|d| (Some(d.day.clone()), d.photos as usize))
            .collect();
        assert!(expected.is_sorted_by(|a, b| a.0 > b.0), "{name}");
        if !newest_first {
            expected.reverse();
        }
        let dated: usize = expected.iter().map(|d| d.1).sum();
        if dated < total {
            expected.push((None, total - dated));
        }
        assert_eq!(sections(&photos), expected, "{name}");
        let facets = catalog.facets(Some(&query)).unwrap();
        assert_eq!(facets.total, total, "{name}");
        let days = facets.days.iter();
        let days: Vec<_> = days.map(|d| (&d.value, d.count)).collect();
        let counted = calendar.iter().map(|d| (&d.day, d.photos as usize));
        assert_eq!(days, counted.collect::<Vec<_>>(), "{name}");
        assert_eq!(facets.last_day.as_ref(), days.first().map(|d| d.0));
        assert_eq!(facets.first_day.as_ref(), days.last().map(|d| d.0));

        if flat == Some(true) {
            let mut sorted = photos.clone();
            sorted.sort_by(|a, b| {
                let time = |p: &PhotoSummary| (p.day.clone(), p.captured_at.clone(), p.id);
                let undated = |p: &PhotoSummary| (p.day.is_none(), p.captured_at.is_none());
                let same_day = a.day == b.day;
                let last = if same_day {
                    undated(a).cmp(&undated(b))
                } else {
                    a.day.is_none().cmp(&b.day.is_none())
                };
                let by_time = time(a).cmp(&time(b));
                last.then(if newest_first {
                    by_time.reverse()
                } else {
                    by_time
                })
            });
            let order = |photos: &[PhotoSummary]| photos.iter().map(|p| p.id).collect::<Vec<_>>();
            assert_eq!(order(&photos), order(&sorted), "{name}");
        }
    }

    for day in &calendar {
        let name = format!("{name}, {}", day.day);
        let of_day: Vec<&PhotoSummary> = all
            .iter()
            .filter(|p| p.day.as_ref() == Some(&day.day))
            .collect();
        let series: BTreeSet<i64> = of_day.iter().filter_map(|p| p.series_id).collect();
        assert_eq!(day.series as usize, series.len(), "{name}");
        let cover = of_day.iter().max_by(|a, b| {
            let accepted = |p: &PhotoSummary| p.flag != Flag::Reject;
            let quality = |p: &PhotoSummary| p.quality.unwrap_or(-1.0);
            accepted(a)
                .cmp(&accepted(b))
                .then(quality(a).total_cmp(&quality(b)))
                .then(b.id.cmp(&a.id))
        });
        assert_eq!(Some(day.cover_id), cover.map(|p| p.id), "{name}");
        // Opening the day lists exactly these photos.
        let opened = PhotoQuery {
            from: Some(day.day.clone()),
            to: Some(day.day.clone()),
            ..query.clone()
        };
        let (photos, total) = paged(catalog, &opened);
        assert_eq!(total, day.photos as usize, "{name}");
        assert_eq!(
            ids(&photos),
            of_day.iter().map(|p| p.id).collect(),
            "{name}"
        );
        let alone = catalog.calendar_days(&opened).unwrap();
        assert_eq!(alone, std::slice::from_ref(day), "{name}");
    }
}
