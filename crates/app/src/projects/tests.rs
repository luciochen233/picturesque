use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

use chrono::{NaiveDate, NaiveDateTime};
use picturesque_core::decision::{Decision, Flag, Rating};
use picturesque_core::media::MediaFormat;
use picturesque_core::metadata::{CaptureMetadata, CaptureTime, GeoPoint, Place};
use picturesque_core::photo::{Asset, NewPhoto, PhotoAssets, PhotoId};
use picturesque_core::ranking::Ranked;
use picturesque_core::series::Subject;

use super::service::shared_place;
use super::*;
use crate::hooks::EventHooks;
use crate::library::PhotoQuery;
use crate::ports::catalog::{PhotoCatalog, StoredSeries};
use crate::ports::events::{AppEvent, EventSink};
use crate::ports::projects::PlaceCount;
use crate::series::SeriesStatus;
use crate::testing::{FakeMetadata, MemFs, TestWorld, fake_hash};

fn world() -> TestWorld {
    TestWorld::new(MemFs::default(), FakeMetadata::default())
}

fn service(world: &TestWorld) -> ProjectService {
    ProjectService::new(world.projects.clone(), world.events.clone())
}

fn at(day: u32, minutes: i64) -> NaiveDateTime {
    let day = NaiveDate::from_ymd_opt(2026, 5, day).unwrap();
    day.and_hms_opt(10, 0, 0).unwrap() + chrono::Duration::minutes(minutes)
}

/// Adds `count` photos taken a minute apart in `city`.
fn shoot(world: &TestWorld, count: usize, start: NaiveDateTime, city: &str) -> Vec<i64> {
    let first = world.catalog.photos.lock().unwrap().len();
    (0..count)
        .map(|i| {
            let name = format!("IMG_{}.JPG", first + i);
            let taken = start + chrono::Duration::minutes(i as i64);
            let photo = NewPhoto {
                metadata: CaptureMetadata {
                    captured_at: Some(CaptureTime::new(taken, None)),
                    gps: GeoPoint::new(38.7, -9.1),
                    place: Some(Place {
                        city: city.into(),
                        region: None,
                        country: "Portugal".into(),
                        country_code: "PT".into(),
                    }),
                    ..Default::default()
                },
                assets: PhotoAssets::new(vec![Asset {
                    format: MediaFormat::Jpeg,
                    path: PathBuf::from(&name),
                    size: 1,
                    hash: fake_hash(name.as_bytes()),
                }])
                .unwrap(),
            };
            world.catalog.insert_photo(&photo).unwrap().0
        })
        .collect()
}

fn series(world: &TestWorld, ids: &[i64]) {
    let members: Vec<PhotoId> = ids.iter().copied().map(PhotoId).collect();
    let ranking = members.iter().map(|id| Ranked {
        id: *id,
        score: None,
    });
    world.catalog.series.lock().unwrap().push(StoredSeries {
        group: members[0],
        group_start: None,
        group_members: members.clone(),
        subject: Subject::Other,
        pose: None,
        view: 1,
        tag: String::new(),
        ranking: ranking.collect(),
        best: members[0],
        best_chosen: false,
        likeliness: None,
        edited: false,
        members,
    });
}

fn create(name: Option<&str>, photo_ids: &[i64], whole_series: bool) -> CreateProjectArgs {
    CreateProjectArgs {
        name: name.map(str::to_owned),
        photo_ids: photo_ids.to_vec(),
        whole_series,
    }
}

fn photos(id: i64, photo_ids: &[i64]) -> ProjectPhotosArgs {
    ProjectPhotosArgs {
        id,
        photo_ids: photo_ids.to_vec(),
        whole_series: false,
    }
}

/// How many photos of `ids` each project has.
fn inside(service: &ProjectService, ids: &[i64]) -> Vec<(i64, u32)> {
    let args = PhotoProjectsArgs {
        photo_ids: ids.to_vec(),
    };
    let found = service.of_photos(&args).unwrap();
    found.iter().map(|m| (m.project_id, m.photos)).collect()
}

fn events(world: &TestWorld) -> Vec<usize> {
    let events = world.events.0.lock().unwrap();
    events
        .iter()
        .filter_map(|e| match e {
            AppEvent::ProjectsChanged(s) => Some(s.projects),
            _ => None,
        })
        .collect()
}

#[test]
fn a_shoot_is_suggested_and_reported_once() {
    let world = world();
    let ids = shoot(&world, 80, at(3, 0), "Lisbon");
    let service = service(&world);
    assert!(service.refresh().unwrap());
    let listed = service.projects(None).unwrap();
    assert_eq!(
        listed,
        [ProjectView {
            id: listed[0].id,
            name: None,
            place: Some("Lisbon".into()),
            first_day: Some("2026-05-03".into()),
            last_day: Some("2026-05-03".into()),
            photos: 80,
            series: 0,
            cover_id: Some(ids[0]),
            suggested: true,
        }]
    );
    assert!(!service.refresh().unwrap(), "nothing changed");
    assert_eq!(events(&world), [1]);

    // More photos of it: the same project.
    shoot(&world, 20, at(3, 80), "Lisbon");
    assert!(service.refresh().unwrap());
    let grown = service.projects(None).unwrap();
    assert_eq!((grown[0].id, grown[0].photos), (listed[0].id, 100));
}

#[test]
fn keeping_naming_and_changing_a_suggestion_make_it_the_users() {
    type Change = fn(&ProjectService, i64, &[i64]) -> ProjectView;
    let changes: [(&str, Change); 4] = [
        ("keep", |s, id, _| s.keep(ProjectArgs { id }).unwrap()),
        ("name", |s, id, _| {
            let name = Some("  Ana's wedding ".into());
            s.rename(&RenameProjectArgs { id, name }).unwrap()
        }),
        ("add", |s, id, ids| {
            let added = s.add(&photos(id, &ids[79..])).unwrap();
            assert_eq!(added.photo_ids, ids[80..]);
            added.project
        }),
        ("remove", |s, id, ids| {
            let removed = s.remove(&photos(id, &ids[78..])).unwrap();
            assert_eq!(removed.photo_ids, ids[78..80]);
            removed.project
        }),
    ];
    for (what, change) in changes {
        let world = world();
        let mut ids = shoot(&world, 80, at(3, 0), "Lisbon");
        ids.extend(shoot(&world, 2, at(20, 0), "Porto"));
        let service = service(&world);
        service.refresh().unwrap();
        let id = service.projects(None).unwrap()[0].id;
        let changed = change(&service, id, &ids);
        assert!(!changed.suggested, "{what}");
        assert_eq!(changed.id, id, "{what}");
        if what == "name" {
            assert_eq!(changed.name.as_deref(), Some("Ana's wedding"));
        }
        assert_eq!(service.projects(None).unwrap(), [changed], "{what}");
        // It keeps its photos when they stop looking like a project, and is
        // not suggested a second time.
        world.catalog.photos.lock().unwrap().truncate(10);
        assert!(!service.refresh().unwrap(), "{what}");
        assert_eq!(service.projects(None).unwrap()[0].photos, 10, "{what}");
    }
}

#[test]
fn removed_photos_stay_out_until_they_are_added_again() {
    let world = world();
    let ids = shoot(&world, 80, at(3, 0), "Lisbon");
    let service = service(&world);
    service.refresh().unwrap();
    let id = service.projects(None).unwrap()[0].id;
    service.remove(&photos(id, &ids[..5])).unwrap();
    let later = shoot(&world, 10, at(3, 80), "Lisbon");
    assert!(service.refresh().unwrap());
    assert_eq!(inside(&service, &ids[..5]), []);
    assert_eq!(inside(&service, &later), [(id, 10)]);
    // Every photo is still in the library.
    assert_eq!(world.catalog.photo_count().unwrap(), 90);
    let back = service.add(&photos(id, &ids[..5])).unwrap();
    assert_eq!(back.photo_ids, ids[..5]);
    assert_eq!(back.project.photos, 90);
}

#[test]
fn a_deleted_project_stays_away_and_can_come_back_as_it_was() {
    for kept in [false, true] {
        let world = world();
        shoot(&world, 80, at(3, 0), "Lisbon");
        let service = service(&world);
        service.refresh().unwrap();
        let id = service.projects(None).unwrap()[0].id;
        if kept {
            service.keep(ProjectArgs { id }).unwrap();
        }
        let before = service.projects(None).unwrap();
        service.delete(ProjectArgs { id }).unwrap();
        assert!(!service.refresh().unwrap());
        assert_eq!(service.projects(None).unwrap(), []);
        assert_eq!(inside(&service, &[1]), []);
        for refused in [
            service.keep(ProjectArgs { id }).unwrap_err(),
            service.add(&photos(id, &[1])).unwrap_err(),
            service.remove(&photos(id, &[1])).unwrap_err(),
        ] {
            let message = format!("There is no project {id}.");
            assert_eq!(refused, ProjectError::NotFound(message));
        }
        service.restore(ProjectArgs { id }).unwrap();
        assert_eq!(service.projects(None).unwrap(), before);
    }
}

#[test]
fn a_project_of_the_user_has_the_photos_they_chose() {
    let world = world();
    let ids = shoot(&world, 6, at(3, 0), "Lisbon");
    series(&world, &ids[1..4]);
    let service = service(&world);
    let one = service.create(&create(Some("One"), &ids[1..2], false));
    let one = one.unwrap();
    assert_eq!((one.photos, one.series, one.suggested), (1, 1, false));
    let whole = service.create(&create(Some(" "), &[ids[0], ids[2]], true));
    let whole = whole.unwrap();
    assert_eq!((whole.name, whole.photos, whole.series), (None, 4, 1));
    // Photos may be in several projects.
    assert_eq!(inside(&service, &ids), [(one.id, 1), (whole.id, 4)]);
    let whole_series = true;
    let args = ProjectPhotosArgs {
        whole_series,
        ..photos(whole.id, &ids[3..4])
    };
    let removed = service.remove(&args).unwrap();
    assert_eq!(removed.photo_ids, ids[1..4]);
    assert_eq!(service.add(&args).unwrap().photo_ids, ids[1..4]);
    // Nothing given, nothing decided.
    let nothing = service.add(&photos(whole.id, &[])).unwrap();
    assert_eq!(nothing.photo_ids, Vec::<i64>::new());
}

#[test]
fn refused_changes_change_nothing() {
    let world = world();
    let ids = shoot(&world, 3, at(3, 0), "Lisbon");
    let service = service(&world);
    let project = service.create(&create(None, &ids[..1], false)).unwrap();
    let no_photo = ProjectError::NotFound("There is no photo 99.".into());
    let no_project = ProjectError::NotFound("There is no project 7.".into());
    assert_eq!(
        service.create(&create(None, &[ids[1], 99], false)),
        Err(no_photo.clone())
    );
    let mixed = photos(project.id, &[ids[1], 99]);
    assert_eq!(service.add(&mixed), Err(no_photo.clone()));
    let mixed = photos(project.id, &[ids[0], 99]);
    assert_eq!(service.remove(&mixed), Err(no_photo));
    assert_eq!(service.add(&photos(7, &ids)), Err(no_project.clone()));
    assert_eq!(
        service.delete(ProjectArgs { id: 7 }),
        Err(no_project.clone())
    );
    assert_eq!(service.restore(ProjectArgs { id: 7 }), Err(no_project));
    assert_eq!(
        service.create(&create(Some("Empty"), &[], false)),
        Err(ProjectError::Invalid(
            "A project needs at least one photo.".into()
        ))
    );
    let long = "x".repeat(MAX_NAME + 1);
    assert!(matches!(
        service.create(&create(Some(&long), &ids, false)),
        Err(ProjectError::Invalid(_))
    ));
    assert_eq!(service.projects(None).unwrap(), [project]);
}

#[test]
fn projects_are_listed_newest_first_with_what_matches() {
    let world = world();
    let old = shoot(&world, 4, at(3, 0), "Lisbon");
    let new = shoot(&world, 4, at(20, 0), "Porto");
    let undated = shoot(&world, 1, at(1, 0), "Faro");
    world.catalog.photos.lock().unwrap()[8].metadata.captured_at = None;
    let service = service(&world);
    let make = |ids: &[i64]| service.create(&create(None, ids, false)).unwrap().id;
    let both = make(&[&old[..], &new[..2]].concat());
    let (first, last, never) = (make(&old), make(&new), make(&undated));
    let ids = |list: &[ProjectView]| list.iter().map(|p| p.id).collect::<Vec<_>>();
    let all = service.projects(None).unwrap();
    assert_eq!(ids(&all), [last, both, first, never]);

    let filter = PhotoQuery {
        photo_ids: Some(vec![old[1], old[2]]),
        ..Default::default()
    };
    for (id, flag) in [(old[1], Flag::Reject), (old[2], Flag::Unflagged)] {
        let rating = Rating::new(0).unwrap();
        let decision = Decision { flag, rating };
        world.catalog.set_decision(PhotoId(id), decision).unwrap();
    }
    let some = service.projects(Some(&filter)).unwrap();
    assert_eq!(ids(&some), [last, both, first, never]);
    let counts: Vec<_> = some.iter().map(|p| (p.photos, p.cover_id)).collect();
    // The rejected photo is no cover while there is another.
    let best = Some(old[2]);
    assert_eq!(counts, [(0, None), (2, best), (2, best), (0, None)]);
    // The project itself is described as a whole.
    assert_eq!(some[1].place.as_deref(), Some("Lisbon"));
    assert_eq!(some[1].first_day.as_deref(), Some("2026-05-03"));
    assert_eq!(some[1].last_day.as_deref(), Some("2026-05-20"));
    assert_eq!(some[0].place.as_deref(), Some("Porto"));
}

#[test]
fn the_id_of_a_suggestion_that_went_is_not_used_again() {
    let world = world();
    shoot(&world, 80, at(3, 0), "Lisbon");
    let service = service(&world);
    service.refresh().unwrap();
    let id = service.projects(None).unwrap()[0].id;
    world.catalog.photos.lock().unwrap().truncate(3);
    service.refresh().unwrap();
    assert_eq!(service.projects(None).unwrap(), []);
    let made = service.create(&create(None, &[1], false)).unwrap();
    assert!(made.id > id);
}

#[test]
fn places_are_the_city_or_the_country_most_photos_share() {
    let place = |city: &str, country: &str, photos| PlaceCount {
        city: Some(city.into()),
        country: Some(country.into()),
        photos,
    };
    let shared = |places: &[PlaceCount]| shared_place(places);
    assert_eq!(shared(&[]), None);
    let lisbon = place("Lisbon", "Portugal", 6);
    let porto = place("Porto", "Portugal", 5);
    assert_eq!(
        shared(&[porto.clone(), lisbon.clone()]).as_deref(),
        Some("Lisbon")
    );
    // Half of them is not most of them.
    let half = place("Porto", "Portugal", 6);
    assert_eq!(shared(&[lisbon.clone(), half]).as_deref(), Some("Portugal"));
    let madrid = place("Madrid", "Spain", 11);
    assert_eq!(shared(&[lisbon, porto, madrid]), None);
    let (a, b) = (place("Paris", "France", 3), place("Paris", "Texas", 3));
    assert_eq!(shared(&[a, b]), None);
}

#[test]
fn new_series_refresh_the_projects_in_the_background() {
    let world = world();
    let hooks = Arc::new(EventHooks::new(world.events.clone()));
    let events_sink: Arc<dyn EventSink> = hooks.clone();
    let service = Arc::new(ProjectService::new(world.projects.clone(), events_sink));
    let _ = hooks.projects.set(Arc::clone(&service));
    let wait_for = |count: usize| {
        let start = Instant::now();
        while events(&world).len() < count {
            assert!(start.elapsed() < Duration::from_secs(20), "no refresh");
            std::thread::sleep(Duration::from_millis(10));
        }
    };
    let changed = AppEvent::SeriesChanged(SeriesStatus {
        series: 0,
        photos: 0,
        leaves: 0,
    });
    shoot(&world, 80, at(3, 0), "Lisbon");
    // Before the start nothing runs; the start itself refreshes.
    hooks.emit(&changed);
    assert!(events(&world).is_empty());
    service.start();
    wait_for(1);
    shoot(&world, 80, at(20, 0), "Lisbon");
    hooks.emit(&changed);
    wait_for(2);
    assert_eq!(events(&world), [1, 2]);
    service.stop();
    shoot(&world, 80, at(28, 0), "Lisbon");
    assert!(!service.refresh().unwrap(), "stopped: nothing is written");
}
