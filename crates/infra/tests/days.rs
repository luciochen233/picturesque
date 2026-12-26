//! The days of photos (ADR-0024) on SQLite: stored with the series, and the
//! same in the timeline, the filters and the calendar.

#[path = "support/timeline.rs"]
mod timeline;

use std::sync::Arc;

use chrono::{FixedOffset, NaiveDate, NaiveDateTime, TimeDelta};
use picturesque_app::library::{CalendarDay, PhotoQuery, PhotoSort};
use picturesque_app::ports::catalog::{PhotoCatalog, PhotoScore};
use picturesque_app::series::SeriesService;
use picturesque_core::decision::{Decision, Flag};
use picturesque_core::metadata::CaptureTime;
use picturesque_core::photo::PhotoId;
use picturesque_infra::catalog::SqliteCatalog;

use timeline::{Silent, check_days, insert, paged};

struct Library {
    catalog: Arc<SqliteCatalog>,
    service: SeriesService,
    photos: i64,
}

impl Library {
    fn new() -> Self {
        let catalog = Arc::new(SqliteCatalog::open_in_memory().unwrap());
        Self {
            service: SeriesService::new(catalog.clone(), catalog.clone(), Arc::new(Silent)),
            catalog,
            photos: 0,
        }
    }

    /// Adds `count` photos a second apart from `start` (`12T22:30:00` of
    /// October 2026) on: a series, when there are several.
    fn shoot(&mut self, start: &str, count: i64) -> Vec<i64> {
        self.shoot_at(start, count, None)
    }

    fn shoot_at(&mut self, start: &str, count: i64, offset: Option<i32>) -> Vec<i64> {
        let start: NaiveDateTime = format!("2026-10-{start}").parse().unwrap();
        let offset = offset.and_then(|hours| FixedOffset::east_opt(hours * 3600));
        let scene = self.photos as u64 + 1;
        (0..count)
            .map(|k| {
                let at = CaptureTime::new(start + TimeDelta::seconds(k), offset);
                self.add(Some(at), scene)
            })
            .collect()
    }

    fn add(&mut self, at: Option<CaptureTime>, scene: u64) -> i64 {
        self.photos += 1;
        insert(&self.catalog, self.photos, at, scene);
        self.photos
    }

    /// (day, photos, series) of the calendar, newest first.
    fn calendar(&self) -> Vec<(String, u32, u32)> {
        let days = self.catalog.calendar_days(&PhotoQuery::default()).unwrap();
        days.into_iter()
            .map(|d| (d.day, d.photos, d.series))
            .collect()
    }

    fn list(&self, sort: PhotoSort, flat: bool) -> Vec<i64> {
        let query = PhotoQuery {
            sort: Some(sort),
            flat: Some(flat),
            ..Default::default()
        };
        paged(&self.catalog, &query)
            .0
            .iter()
            .map(|p| p.id)
            .collect()
    }

    fn flag(&self, id: i64, flag: Flag) {
        let decision = Decision {
            flag,
            ..Default::default()
        };
        self.catalog.set_decision(PhotoId(id), decision).unwrap();
    }
}

/// An afternoon, a party from 22:30 to 02:40 and the morning after.
fn party() -> Library {
    let mut library = Library::new();
    library.shoot("12T15:00:00", 3); // 1-3
    library.shoot("12T22:30:00", 4); // 4-7
    library.shoot("12T23:15:00", 1); // 8
    library.shoot("12T23:59:58", 5); // 9-13, over midnight
    library.shoot("13T00:45:00", 3); // 14-16
    library.shoot("13T01:30:00", 1); // 17
    library.shoot("13T02:39:00", 4); // 18-21
    library.shoot("13T09:00:00", 3); // 22-24
    library.service.recompute().unwrap();
    library
}

fn queries() -> Vec<(&'static str, PhotoQuery)> {
    vec![
        ("all", PhotoQuery::default()),
        (
            "stacked",
            PhotoQuery {
                collapse_series: Some(true),
                ..Default::default()
            },
        ),
        (
            "one series unstacked",
            PhotoQuery {
                collapse_series: Some(true),
                expanded_series: Some(vec![9]),
                ..Default::default()
            },
        ),
        (
            "not rejected, stacked",
            PhotoQuery {
                flags: Some(vec![Flag::Pick, Flag::Unflagged]),
                collapse_series: Some(true),
                ..Default::default()
            },
        ),
        (
            "rejected",
            PhotoQuery {
                flags: Some(vec![Flag::Reject]),
                ..Default::default()
            },
        ),
        (
            "some days",
            PhotoQuery {
                from: Some("2026-10-12".into()),
                to: Some("2026-10-13".into()),
                ..Default::default()
            },
        ),
    ]
}

#[test]
fn a_party_is_on_the_day_it_began() {
    let library = party();
    assert_eq!(
        library.calendar(),
        [
            ("2026-10-13".into(), 3, 1),
            // Without the single photos 8 and 17: five series.
            ("2026-10-12".into(), 21, 5),
        ]
    );
    for id in [9, 13, 14] {
        library.flag(id, Flag::Reject);
    }
    for (name, query) in queries() {
        check_days(&library.catalog, &query, name);
    }
    // From one day on, and up to one.
    let count = |from: Option<&str>, to: Option<&str>| {
        let query = PhotoQuery {
            from: from.map(Into::into),
            to: to.map(Into::into),
            ..Default::default()
        };
        library.catalog.query(&query).unwrap().total
    };
    assert_eq!(count(Some("2026-10-13"), None), 3);
    assert_eq!(count(None, Some("2026-10-12")), 21);
    assert_eq!(count(None, Some("2026-10-11")), 0);
}

#[test]
fn flat_lists_photos_at_their_own_time() {
    let mut library = party();
    // A photo inside another series, one at the same second as another, and
    // undated ones: alone, and merged into a series of the party.
    let inside = library.shoot("12T22:30:01", 1)[0];
    let undated = library.add(None, 900);
    let merged = library.add(None, 901);
    library.service.recompute().unwrap();
    let ids = [PhotoId(14), PhotoId(merged)];
    library.service.merge(&ids).unwrap();
    for (name, query) in queries() {
        check_days(&library.catalog, &query, name);
    }

    let mut party: Vec<i64> = (4..=21).collect();
    party.insert(2, inside);
    party.push(merged);
    let oldest: Vec<i64> = (1..=3)
        .chain(party.iter().copied())
        .chain(22..=24)
        .chain([undated])
        .collect();
    assert_eq!(library.list(PhotoSort::CapturedAsc, true), oldest);
    // The other way round, undated photos of a day and of none still last.
    party.pop();
    let newest: Vec<i64> = [24, 23, 22]
        .into_iter()
        .chain(party.into_iter().rev())
        .chain([3, 2, 1, merged, undated])
        .collect();
    assert_eq!(library.list(PhotoSort::CapturedDesc, true), newest);
    // Without effect on other sorts.
    assert_eq!(
        library.list(PhotoSort::ImportedDesc, true),
        (1..=library.photos).rev().collect::<Vec<_>>()
    );
}

#[test]
fn a_cursor_of_another_order_is_refused() {
    let library = party();
    let query = |flat, cursor| PhotoQuery {
        flat,
        cursor,
        limit: Some(5),
        ..Default::default()
    };
    let page = library.catalog.query(&query(Some(true), None)).unwrap();
    assert!(page.next_cursor.is_some());
    assert!(
        library
            .catalog
            .query(&query(None, page.next_cursor))
            .is_err()
    );
}

#[test]
fn the_pictures_clocks_decide() {
    let mut library = Library::new();
    // 40 minutes apart on the clocks, 8 hours in between.
    library.shoot_at("12T23:50:00", 2, Some(2));
    library.shoot_at("13T00:30:00", 2, Some(-6));
    library.service.recompute().unwrap();
    assert_eq!(
        library.calendar(),
        [("2026-10-13".into(), 2, 1), ("2026-10-12".into(), 2, 1)]
    );
}

#[test]
fn the_first_run_fills_the_days_of_an_existing_library() {
    let library = party();
    let expected = library.calendar();
    // As the catalog was before it knew days: until the first run, photos
    // are on the date of their series.
    library.catalog.replace_days(&[]).unwrap();
    assert_eq!(
        library.calendar(),
        [("2026-10-13".into(), 11, 3), ("2026-10-12".into(), 13, 3)]
    );
    check_days(&library.catalog, &PhotoQuery::default(), "before");
    let catalog = Arc::clone(&library.catalog);
    let service = SeriesService::new(catalog.clone(), catalog, Arc::new(Silent));
    service.recompute().unwrap();
    assert_eq!(library.calendar(), expected);
}

#[test]
fn photos_imported_during_the_night_keep_the_sections_whole() {
    // Not worked out yet: on its own date, between photos of the day before.
    let mut library = party();
    let new = library.shoot("13T01:31:00", 1)[0];
    check_days(&library.catalog, &PhotoQuery::default(), "just imported");
    assert_eq!(library.calendar()[0], ("2026-10-13".into(), 4, 1));
    library.service.recompute().unwrap();
    check_days(&library.catalog, &PhotoQuery::default(), "worked out");
    assert_eq!(library.calendar()[0], ("2026-10-13".into(), 3, 1));
    // Without the evening, the photos after midnight are on their date.
    for id in (4..=13).chain([new]) {
        library.catalog.remove_photo(PhotoId(id)).unwrap();
    }
    library.service.recompute().unwrap();
    assert_eq!(
        library.calendar(),
        [("2026-10-13".into(), 11, 3), ("2026-10-12".into(), 3, 1)]
    );
}

#[test]
fn stored_days_are_replaced_and_go_with_their_photo() {
    let library = party();
    let day = |d| NaiveDate::from_ymd_opt(2025, 1, d).unwrap();
    // Photo 999 does not exist (deleted while the days were worked out).
    library
        .catalog
        .replace_days(&[
            (PhotoId(1), day(1)),
            (PhotoId(8), day(2)),
            (PhotoId(999), day(3)),
        ])
        .unwrap();
    let of = |id: i64| {
        let query = PhotoQuery {
            photo_ids: Some(vec![id]),
            ..Default::default()
        };
        library.catalog.query(&query).unwrap().photos[0].day.clone()
    };
    assert_eq!(of(1).as_deref(), Some("2025-01-01"));
    assert_eq!(of(8).as_deref(), Some("2025-01-02"));
    assert_eq!(of(17).as_deref(), Some("2026-10-13"));
    library.catalog.remove_photo(PhotoId(8)).unwrap();
    library.catalog.replace_days(&[]).unwrap();
    assert_eq!(of(1).as_deref(), Some("2026-10-12"));
}

#[test]
fn the_cover_is_the_best_matching_photo_of_the_day() {
    let library = party();
    let cover = |query: &PhotoQuery| -> Vec<i64> {
        let days: Vec<CalendarDay> = library.catalog.calendar_days(query).unwrap();
        days.iter().map(|d| d.cover_id).collect()
    };
    let all = PhotoQuery::default();
    // Without scores, the first photo.
    assert_eq!(cover(&all), [22, 1]);
    let score = |id, score| PhotoScore {
        id: PhotoId(id),
        score,
        aesthetic: None,
        critique: None,
        eyes_closed: None,
        faces: 0,
        keeper: false,
        reject: None,
    };
    library
        .catalog
        .replace_scores(&[
            score(2, 0.4),
            score(12, 0.9),
            score(18, 0.7),
            score(16, 0.7),
            score(24, 0.1),
        ])
        .unwrap();
    assert_eq!(cover(&all), [24, 12]);
    // A rejected photo only when there is no other; the first of equals.
    library.flag(12, Flag::Reject);
    library.flag(24, Flag::Reject);
    assert_eq!(cover(&all), [22, 16]);
    let rejected = PhotoQuery {
        flags: Some(vec![Flag::Reject]),
        ..Default::default()
    };
    assert_eq!(cover(&rejected), [24, 12]);
}
