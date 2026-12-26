//! Projects on SQLite, and suggested from a made-up year through the API.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use chrono::{Duration, FixedOffset, NaiveDate, NaiveDateTime};
use picturesque_app::api::{Api, ApiErrorCode, AppContext};
use picturesque_app::library::PhotoQuery;
use picturesque_app::ports::catalog::{PhotoCatalog, PhotoScore};
use picturesque_app::ports::events::{AppEvent, EventSink};
use picturesque_app::ports::projects::{ProjectStore, ProjectStoreError};
use picturesque_core::decision::{Decision, Flag, Rating};
use picturesque_core::hash::ContentHash;
use picturesque_core::media::MediaFormat;
use picturesque_core::metadata::{CaptureMetadata, CaptureTime, GeoPoint, Place};
use picturesque_core::photo::{Asset, NewPhoto, PhotoAssets, PhotoId};
use picturesque_core::projects::{Change, Membership};
use picturesque_infra::catalog::SqliteCatalog;
use serde_json::{Value, json};

#[derive(Default)]
struct Recorded(Mutex<Vec<AppEvent>>);

impl EventSink for Recorded {
    fn emit(&self, event: &AppEvent) {
        self.0.lock().unwrap().push(event.clone());
    }
}

fn at(day: i64, hour: f64) -> NaiveDateTime {
    let start = NaiveDate::from_ymd_opt(2025, 1, 1).unwrap();
    let start = start.and_hms_opt(0, 0, 0).unwrap();
    start + Duration::days(day) + Duration::seconds((hour * 3600.0) as i64)
}

/// A city and its position.
type City = (&'static str, &'static str, f64, f64);
const HOME: City = ("Lisbon", "Portugal", 38.72, -9.14);
const WORK: City = ("Amadora", "Portugal", 38.76, -9.23);
const PORTO: City = ("Porto", "Portugal", 41.15, -8.61);
const BRAGA: City = ("Braga", "Portugal", 41.55, -8.42);
const VIGO: City = ("Vigo", "Spain", 42.23, -8.72);

fn insert(catalog: &SqliteCatalog, taken: Option<NaiveDateTime>, city: Option<City>) -> i64 {
    let n = catalog.photo_count().unwrap() + 1;
    let mut hash = [0u8; 32];
    hash[..8].copy_from_slice(&n.to_le_bytes());
    let photo = NewPhoto {
        metadata: CaptureMetadata {
            captured_at: taken.map(|t| CaptureTime::new(t, FixedOffset::east_opt(0))),
            gps: city.and_then(|(_, _, lat, lon)| GeoPoint::new(lat, lon)),
            place: city.map(|(city, country, _, _)| Place {
                city: city.into(),
                region: None,
                country: country.into(),
                country_code: country[..2].to_uppercase(),
            }),
            ..Default::default()
        },
        assets: PhotoAssets::new(vec![Asset {
            format: MediaFormat::Jpeg,
            path: PathBuf::from(format!("{n}.jpg")),
            size: 1,
            hash: ContentHash::from_bytes(hash),
        }])
        .unwrap(),
    };
    catalog.insert_photo(&photo).unwrap().0
}

/// `count` photos spread over `minutes`.
fn shoot(
    catalog: &SqliteCatalog,
    count: i32,
    start: NaiveDateTime,
    minutes: i32,
    city: City,
) -> Vec<i64> {
    (0..count)
        .map(|i| {
            let taken = start + Duration::seconds(i64::from(i * minutes * 60 / count));
            insert(catalog, Some(taken), Some(city))
        })
        .collect()
}

fn ids(photos: &[i64]) -> Vec<PhotoId> {
    photos.iter().copied().map(PhotoId).collect()
}

fn api(catalog: &Arc<SqliteCatalog>, cache: &Path, events: Arc<dyn EventSink>) -> Api {
    Api::new(AppContext {
        people_store: catalog.clone(),
        project_store: catalog.clone(),
        pipeline_store: catalog.clone(),
        watcher: Arc::new(picturesque_app::ports::watcher::NoWatcher),
        critic: Arc::new(picturesque_infra::critic::CriticAdapter::new()),
        computer: Arc::new(picturesque_infra::computer::SystemComputer::default()),
        settings_store: catalog.clone(),
        catalog: catalog.clone(),
        fs: Arc::new(picturesque_infra::fs::StdFileSystem),
        metadata: Arc::new(picturesque_infra::metadata::ExifMetadataReader),
        geocoder: Arc::new(picturesque_infra::geocode::GeoNamesGeocoder::default()),
        events,
        decoder: Arc::new(picturesque_infra::images::VipsDecoder),
        sidecars: Arc::new(picturesque_infra::xmp::XmpSidecars),
        pixels: Arc::new(picturesque_infra::images::VipsPixels),
        analyzers: Vec::new(),
        inference: Arc::new(picturesque_infra::inference::OrtEngine::new(1)),
        models: Vec::new(),
        model_store: Arc::new(picturesque_infra::models::HttpModelStore::new(
            cache.join("models"),
        )),
        cache_dir: cache.to_path_buf(),
    })
    .unwrap()
}

#[test]
fn a_year_of_photos_suggests_its_trip_and_its_event() {
    let dir = tempfile::tempdir().unwrap();
    let catalog = Arc::new(SqliteCatalog::open(&dir.path().join("catalog.sqlite")).unwrap());
    let (mut trip, mut event) = (Vec::new(), Vec::new());
    for day in 0..365 {
        // A few snapshots on most days, at home or at work.
        let usual = |hour| {
            let city = if day % 7 < 5 { WORK } else { HOME };
            shoot(&catalog, 1 + (day * 7 % 5) as i32, at(day, hour), 90, city);
        };
        match day {
            100..=104 => {
                let city = [PORTO, PORTO, BRAGA, VIGO, PORTO][(day - 100) as usize];
                trip.extend(shoot(&catalog, 40, at(day, 10.0), 420, city));
            }
            200 => {
                usual(9.0);
                event = shoot(&catalog, 260, at(day, 17.0), 340, HOME);
            }
            _ if day % 10 == 3 => {}
            _ => usual(12.0),
        }
    }
    let undated = insert(&catalog, None, Some(PORTO));
    let events: Arc<Recorded> = Arc::default();
    let api = api(&catalog, dir.path(), events.clone());
    let call = |command: &str, args: Value| api.call(command, args).unwrap();
    api.recompute_series().unwrap();
    assert!(api.refresh_projects().unwrap());
    assert!(!api.refresh_projects().unwrap(), "nothing new");
    let count = |e: &AppEvent| match e {
        AppEvent::ProjectsChanged(s) => Some(s.projects),
        _ => None,
    };
    let changed: Vec<usize> = events.0.lock().unwrap().iter().filter_map(count).collect();
    assert_eq!(changed, [2]);

    let listed = call("projects", Value::Null);
    let brief = |p: &Value| {
        json!([
            p["name"],
            p["place"],
            p["first_day"],
            p["last_day"],
            p["photos"],
            p["cover_id"],
            p["suggested"]
        ])
    };
    let briefs: Vec<Value> = listed.as_array().unwrap().iter().map(brief).collect();
    assert_eq!(
        briefs,
        [
            json!([
                null,
                "Lisbon",
                "2025-07-20",
                "2025-07-20",
                260,
                event[0],
                true
            ]),
            json!([
                null,
                "Porto",
                "2025-04-11",
                "2025-04-15",
                200,
                trip[0],
                true
            ]),
        ]
    );
    let (event_id, trip_id) = (listed[0]["id"].clone(), listed[1]["id"].clone());
    // The timeline of a project has exactly its photos.
    let page = call(
        "query_photos",
        json!({ "projects": [trip_id], "sort": "captured_asc", "limit": 1000 }),
    );
    let page = page["photos"].as_array().unwrap();
    let mut shown: Vec<i64> = page.iter().map(|p| p["id"].as_i64().unwrap()).collect();
    shown.sort_unstable();
    assert_eq!(shown, trip);

    // Named, a photo taken out, and more photos of the trip imported.
    let named = call(
        "rename_project",
        json!({ "id": trip_id, "name": "The north" }),
    );
    assert_eq!(named["name"], "The north");
    assert_eq!(named["suggested"], false);
    let removed = call(
        "remove_from_project",
        json!({ "id": trip_id, "photo_ids": [trip[7]] }),
    );
    assert_eq!(removed["photo_ids"], json!([trip[7]]));
    assert_eq!(removed["project"]["photos"], 199);
    let more = shoot(&catalog, 30, at(102, 18.0), 60, BRAGA);
    // The event is not wanted.
    let deleted = call("delete_project", json!({ "id": event_id }));
    assert_eq!(deleted, Value::Null);
    api.recompute_series().unwrap();
    assert!(api.refresh_projects().unwrap());
    let listed = call("projects", Value::Null);
    assert_eq!(listed.as_array().unwrap().len(), 1);
    assert_eq!(listed[0]["id"], trip_id);
    assert_eq!(listed[0]["photos"], 229);
    let inside = |photos: &[i64]| call("photo_projects", json!({ "photo_ids": photos }));
    assert_eq!(
        inside(&more),
        json!([{ "project_id": trip_id, "photos": 30 }])
    );
    assert_eq!(inside(&[trip[7], undated, event[0]]), json!([]));

    let restored = call("restore_project", json!({ "id": event_id }));
    assert_eq!(restored["suggested"], true);
    assert_eq!(restored["photos"], 260);
    // Only the photos that match count.
    let filtered = call("projects", json!({ "filter": { "city": "Braga" } }));
    let counts: Vec<&Value> = filtered
        .as_array()
        .unwrap()
        .iter()
        .map(|p| &p["photos"])
        .collect();
    assert_eq!(counts, [0, 70]);
    assert_eq!(filtered[1]["place"], "Porto");

    let error = api
        .call(
            "add_to_project",
            json!({ "id": trip_id, "photo_ids": [undated, 99_999] }),
        )
        .unwrap_err();
    assert_eq!(error.code, ApiErrorCode::NotFound);
    assert_eq!(error.message, "There is no photo 99999.");
    assert_eq!(inside(&[undated]), json!([]), "nothing half done");
}

#[test]
fn projects_appear_by_themselves_while_the_app_runs() {
    let dir = tempfile::tempdir().unwrap();
    let catalog = Arc::new(SqliteCatalog::open(&dir.path().join("catalog.sqlite")).unwrap());
    shoot(&catalog, 80, at(3, 10.0), 60, HOME);
    let api = api(&catalog, dir.path(), Arc::new(Recorded::default()));
    let wait_for = |count: usize| {
        let start = std::time::Instant::now();
        loop {
            let listed = api.call("projects", Value::Null).unwrap();
            if listed.as_array().unwrap().len() == count {
                return;
            }
            assert!(start.elapsed().as_secs() < 30, "{listed}");
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
    };
    api.start_background_work();
    wait_for(1);
    // Another shoot comes in; the new series lead to a new suggestion.
    shoot(&catalog, 80, at(40, 10.0), 10, HOME);
    api.recompute_series().unwrap();
    wait_for(2);
    api.shutdown();
}

/// Six photos: 1–4 on the first day in Lisbon, 5 a day later in Porto and 6
/// undated without a place.
fn six(catalog: &SqliteCatalog) {
    shoot(catalog, 4, at(0, 10.0), 4, HOME);
    insert(catalog, Some(at(1, 10.0)), Some(PORTO));
    insert(catalog, None, None);
}

#[test]
fn listed_projects_count_what_matches() {
    let c = SqliteCatalog::open_in_memory().unwrap();
    six(&c);
    let id = c.create_project(None, &ids(&[1, 2, 3, 4, 5, 6]), false, 0);
    let id = id.unwrap();
    let empty = c.create_project(Some("Undated"), &ids(&[6]), false, 0);
    let empty = empty.unwrap();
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
    c.replace_scores(&[score(2, 0.9), score(3, 0.7), score(4, 0.7)])
        .unwrap();
    let all = c.projects(None).unwrap();
    assert_eq!(all.len(), 2);
    assert_eq!((all[0].photos, all[0].cover), (6, Some(PhotoId(2))));
    assert_eq!(all[0].first_day.as_deref(), Some("2025-01-01"));
    assert_eq!(all[0].last_day.as_deref(), Some("2025-01-02"));
    let places: Vec<_> = all[0]
        .places
        .iter()
        .map(|p| (p.city.as_deref().unwrap(), p.photos))
        .collect();
    assert_eq!(places, [("Lisbon", 4), ("Porto", 1)]);
    assert_eq!((all[1].id, all[1].last_day.as_ref()), (empty, None));

    // Rejected photos are the last choice, however good.
    let reject = Decision {
        flag: Flag::Reject,
        rating: Rating::new(5).unwrap(),
    };
    c.set_decision(PhotoId(2), reject).unwrap();
    let cover = |filter: PhotoQuery| {
        let found = c.projects(Some(&filter)).unwrap();
        (found[0].photos, found[0].cover.map(|p| p.0))
    };
    assert_eq!(cover(PhotoQuery::default()), (6, Some(3)));
    let rejected = PhotoQuery {
        flags: Some(vec![Flag::Reject]),
        collapse_series: Some(true),
        ..Default::default()
    };
    assert_eq!(cover(rejected), (1, Some(2)));
    let porto = PhotoQuery {
        city: Some("Porto".into()),
        ..Default::default()
    };
    assert_eq!(cover(porto), (1, Some(5)));
    let nowhere = PhotoQuery {
        city: Some("Faro".into()),
        ..Default::default()
    };
    assert_eq!(cover(nowhere.clone()), (0, None));
    // The project as a whole is described all the same.
    let found = &c.projects(Some(&nowhere)).unwrap()[0];
    assert_eq!(found.first_day.as_deref(), Some("2025-01-01"));
    assert_eq!(found.places.len(), 2);
    assert_eq!(c.project(id).unwrap(), c.projects(None).unwrap()[0]);
}

#[test]
fn whole_series_and_big_selections() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("catalog.sqlite");
    let c = SqliteCatalog::open(&path).unwrap();
    six(&c);
    let sql = rusqlite::Connection::open(&path).unwrap();
    sql.execute_batch(
        "INSERT INTO series_member (photo_id, series_id, position)
         VALUES (1, 1, 0), (2, 1, 1), (3, 1, 2), (4, 4, 0), (5, 4, 1);",
    )
    .unwrap();
    let id = c
        .create_project(Some("Series"), &ids(&[2, 6]), true, 0)
        .unwrap();
    let project = c.project(id).unwrap();
    assert_eq!((project.photos, project.series), (4, 1));
    assert_eq!(c.add_to_project(id, &ids(&[2, 4]), true), Ok(ids(&[4, 5])));
    assert_eq!(
        c.remove_from_project(id, &ids(&[1]), true),
        Ok(ids(&[1, 2, 3]))
    );
    assert_eq!(c.remove_from_project(id, &ids(&[1, 1]), false), Ok(vec![]));
    assert_eq!(c.add_to_project(id, &ids(&[1, 1]), false), Ok(ids(&[1])));

    // More photos than a statement takes parameters.
    sql.execute_batch(
        "WITH RECURSIVE n(i) AS (SELECT 100 UNION ALL SELECT i + 1 FROM n WHERE i < 40099)
         INSERT INTO photo (id) SELECT i FROM n;",
    )
    .unwrap();
    let many: Vec<PhotoId> = (100..40_100).map(PhotoId).collect();
    assert_eq!(c.add_to_project(id, &many, false).unwrap().len(), 40_000);
    assert_eq!(c.photo_projects(&many), Ok(vec![(id, 40_000)]));
}

#[test]
fn a_refused_change_leaves_a_suggestion_as_it_was() {
    let c = SqliteCatalog::open_in_memory().unwrap();
    six(&c);
    let guessed = c.apply_changes(&[Change::Create(ids(&[1, 2, 3, 77]))], 4);
    // Photo 77 was deleted while the refresh ran.
    assert_eq!(guessed, Ok(vec![5]));
    let before = c.stored_projects().unwrap();
    assert_eq!(before[0].photos.len(), 3);
    let no_photo = |id| Some(ProjectStoreError::NoPhoto(PhotoId(id)));
    let no_project = |id| Some(ProjectStoreError::NoProject(id));
    let wrong = ids(&[4, 99]);
    assert_eq!(c.add_to_project(5, &wrong, false).err(), no_photo(99));
    assert_eq!(c.remove_from_project(5, &wrong, true).err(), no_photo(99));
    assert_eq!(c.create_project(None, &wrong, false, 0).err(), no_photo(99));
    assert_eq!(c.photo_projects(&wrong).err(), no_photo(99));
    assert_eq!(c.add_to_project(6, &ids(&[4]), false).err(), no_project(6));
    assert_eq!(c.rename_project(6, Some("x")).err(), no_project(6));
    assert_eq!(c.keep_project(6).err(), no_project(6));
    assert_eq!(c.set_dismissed(6, true).err(), no_project(6));
    assert_eq!(c.project(6).err(), no_project(6));
    assert_eq!(c.stored_projects().unwrap(), before);
}

#[test]
fn a_refresh_leaves_what_the_user_decided() {
    let c = SqliteCatalog::open_in_memory().unwrap();
    six(&c);
    let created = c
        .apply_changes(
            &[
                Change::Create(ids(&[1, 2, 3])),
                Change::Create(ids(&[4, 5])),
            ],
            0,
        )
        .unwrap();
    let (id, other) = (created[0], created[1]);
    c.remove_from_project(id, &ids(&[1]), false).unwrap();
    c.add_to_project(id, &ids(&[4]), false).unwrap();
    c.keep_project(other).unwrap();
    let update = Change::Update {
        id,
        add: ids(&[1, 5]),
        remove: ids(&[2, 4]),
    };
    let changes = [update, Change::Forget(other), Change::Create(ids(&[6]))];
    let created = c.apply_changes(&changes, 9).unwrap();
    assert_eq!(created, [10], "above the ids already used");
    let stored = c.stored_projects().unwrap();
    assert_eq!(stored.len(), 3, "a kept project is never forgotten");
    let mut photos = stored[0].photos.clone();
    photos.sort_by_key(|(id, _)| *id);
    assert_eq!(
        photos,
        [
            (PhotoId(1), Membership::Removed),
            (PhotoId(3), Membership::Guess),
            (PhotoId(4), Membership::Added),
            (PhotoId(5), Membership::Guess),
        ]
    );
    // A deleted photo leaves its projects; the project stays.
    c.remove_photo(PhotoId(6)).unwrap();
    let last = c.project(10).unwrap();
    assert_eq!((last.photos, last.last_day), (0, None));
    assert_eq!(c.photo_count().unwrap(), 5);
}

#[test]
fn facts_carry_the_day_and_the_series() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("catalog.sqlite");
    let c = SqliteCatalog::open(&path).unwrap();
    six(&c);
    let sql = rusqlite::Connection::open(&path).unwrap();
    sql.execute_batch(
        "INSERT INTO series_member (photo_id, series_id, position) VALUES (1, 1, 0), (2, 1, 1);
         INSERT INTO photo_day (photo_id, day) VALUES (5, '2025-01-01');",
    )
    .unwrap();
    let mut facts = c.project_photos().unwrap();
    facts.sort_by_key(|p| p.id);
    let day = |d| NaiveDate::from_ymd_opt(2025, 1, d);
    let days: Vec<_> = facts.iter().map(|p| p.day).collect();
    assert_eq!(days, [day(1), day(1), day(1), day(1), day(1), None]);
    let series: Vec<_> = facts.iter().map(|p| p.series.map(|s| s.0)).collect();
    assert_eq!(series, [Some(1), Some(1), None, None, None, None]);
    let first = facts[0].taken.unwrap();
    assert_eq!(first.local, at(0, 10.0));
    assert_eq!(first.offset, FixedOffset::east_opt(0));
    assert_eq!(facts[0].location, GeoPoint::new(HOME.2, HOME.3));
    assert_eq!((facts[5].taken, facts[5].location), (None, None));
    // Seconds since 1970, around now.
    assert!(facts[0].imported > 1_700_000_000);
    // The day is what projects are listed by.
    let id = c.create_project(None, &ids(&[5]), false, 0).unwrap();
    let project = c.project(id).unwrap();
    assert_eq!(project.last_day.as_deref(), Some("2025-01-01"));
}
