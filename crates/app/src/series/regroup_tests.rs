//! Smart grouping, merging, splitting, resetting and undo, through the API.

use std::path::PathBuf;

use chrono::NaiveDate;
use picturesque_core::media::MediaFormat;
use picturesque_core::metadata::{CaptureMetadata, CaptureTime};
use picturesque_core::photo::{Asset, NewPhoto, PhotoAssets, PhotoId};
use picturesque_core::similarity::{Hash64, Signature};
use serde_json::{Value, json};

use crate::analysis::similarity::SimilarityAnalyzer;
use crate::analysis::technical::TechnicalAnalyzer;
use crate::api::{Api, ApiErrorCode};
use crate::ports::catalog::PhotoCatalog;
use crate::ports::events::AppEvent;
use crate::ports::settings::SettingsStore;
use crate::settings::SeriesGrouping;
use crate::testing::{FakeMetadata, MemFs, TestWorld, fake_hash};

/// A photo `ms` milliseconds into the shoot (`None`: undated).
fn add(world: &TestWorld, n: usize, ms: Option<i64>) -> i64 {
    let start = NaiveDate::from_ymd_opt(2026, 10, 12)
        .unwrap()
        .and_hms_opt(10, 0, 0)
        .unwrap();
    let name = format!("IMG_{n}.JPG");
    world
        .catalog
        .insert_photo(&NewPhoto {
            metadata: CaptureMetadata {
                captured_at: ms
                    .map(|ms| CaptureTime::new(start + chrono::Duration::milliseconds(ms), None)),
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
        .0
}

fn analyze(world: &TestWorld, id: i64, phash: u64, variance: f32) {
    let id = PhotoId(id);
    let signature = serde_json::to_value(Signature {
        phash: Hash64(phash),
    })
    .unwrap();
    world
        .catalog
        .store_analysis(id, SimilarityAnalyzer::ID, &signature)
        .unwrap();
    let scores = json!({
        "sharpness": 1.0, "exposure": 1.0, "noise": 1.0, "overall": 1.0,
        "laplacian_variance": variance, "highlights_clipped": 0.0,
        "shadows_clipped": 0.0, "mean_brightness": 0.5, "noise_sigma": 1.0,
    });
    world
        .catalog
        .store_analysis(id, TechnicalAnalyzer::ID, &scores)
        .unwrap();
}

const DOG: u64 = 0;
const LAKE: u64 = u64::MAX;

/// Two bursts of four (a dog, then a lake, 6 s apart) and a photo of
/// neither two minutes later; the third of each burst is the sharpest.
fn shoot() -> (TestWorld, Api, Vec<i64>) {
    let world = TestWorld::new(MemFs::new(), FakeMetadata::default());
    let times = [0, 100, 200, 300, 6_000, 6_100, 6_200, 6_300, 120_000];
    let ids: Vec<i64> = times
        .iter()
        .enumerate()
        .map(|(n, ms)| add(&world, n, Some(*ms)))
        .collect();
    for (n, id) in ids.iter().enumerate() {
        let look = match n {
            0..4 => DOG,
            4..8 => LAKE,
            _ => 0xFFFF_FFFF,
        };
        analyze(
            &world,
            *id,
            look ^ (n as u64 % 4),
            if n % 4 == 2 { 9_000.0 } else { 3_000.0 },
        );
    }
    let api = Api::new(world.context()).unwrap();
    api.recompute_series().unwrap();
    (world, api, ids)
}

/// The stored series: members, best, edited.
fn series(world: &TestWorld) -> Vec<(Vec<i64>, i64, bool)> {
    world
        .catalog
        .series
        .lock()
        .unwrap()
        .iter()
        .map(|s| (s.members.iter().map(|m| m.0).collect(), s.best.0, s.edited))
        .collect()
}

fn events(world: &TestWorld) -> usize {
    let events = world.events.0.lock().unwrap();
    events
        .iter()
        .filter(|e| matches!(e, AppEvent::SeriesChanged(_)))
        .count()
}

fn assigned(ids: &[i64], group: Value) -> Value {
    ids.iter()
        .map(|id| json!({ "photo_id": id, "group": group }))
        .collect()
}

#[test]
fn smart_series_have_one_best_photo_and_a_likeliness() {
    let (world, api, ids) = shoot();
    assert_eq!(
        series(&world),
        [
            (ids[..4].to_vec(), ids[2], false),
            (ids[4..8].to_vec(), ids[6], false)
        ]
    );
    let view = api
        .call("photo_series", json!({ "photo_id": ids[5] }))
        .unwrap();
    assert_eq!(view["photo_ids"], json!(ids[4..8]));
    assert_eq!(view["leaf_photo_ids"], view["photo_ids"]);
    assert_eq!((&view["pose"], &view["view"]), (&Value::Null, &json!(1)));
    assert!(view["likeliness"].as_f64().unwrap() > 0.9, "{view}");
    assert_eq!(view["edited"], false);
}

#[test]
fn merging_takes_whole_series_and_single_photos_and_undo_and_redo_round_trip() {
    let (world, api, ids) = shoot();
    let automatic = series(&world);
    let events_before = events(&world);

    // One photo of each burst and the single one.
    let merged = api
        .call(
            "merge_series",
            json!({ "photo_ids": [ids[8], ids[1], ids[6]] }),
        )
        .unwrap();
    assert_eq!(events(&world), events_before + 1);
    assert_eq!(merged["before"], assigned(&ids, Value::Null));
    assert_eq!(merged["after"], assigned(&ids, json!(1)));
    let made = &merged["series"];
    assert_eq!(made.as_array().unwrap().len(), 1);
    assert_eq!(made[0]["series_id"], ids[0]);
    assert_eq!(made[0]["photo_ids"], json!(ids));
    assert_eq!(made[0]["best_photo_id"], ids[2]);
    // Unlike shots honestly read as unlikely.
    assert!(made[0]["likeliness"].as_f64().unwrap() < 0.6, "{made}");
    assert_eq!(series(&world), [(ids.clone(), ids[2], true)]);

    // Regrouping does not undo it.
    api.recompute_series().unwrap();
    assert_eq!(series(&world).len(), 1);

    let undone = api
        .call("assign_series", json!({ "assignments": merged["before"] }))
        .unwrap();
    assert_eq!(series(&world), automatic);
    assert_eq!(undone["before"], merged["after"]);
    assert_eq!(undone["after"], merged["before"]);
    assert_eq!(undone["series"].as_array().unwrap().len(), 3);
    assert_eq!(
        undone["series"][2],
        json!({
            "series_id": null, "photo_ids": [ids[8]],
            "best_photo_id": null, "likeliness": null,
        })
    );
    let redone = api
        .call("assign_series", json!({ "assignments": merged["after"] }))
        .unwrap();
    assert_eq!(redone["series"], merged["series"]);
    assert_eq!(series(&world), [(ids.clone(), ids[2], true)]);
}

#[test]
fn a_smart_split_finds_the_change_and_both_halves_get_a_best_photo() {
    let (world, api, ids) = shoot();
    api.call("merge_series", json!({ "photo_ids": [ids[0], ids[4]] }))
        .unwrap();
    let split = api
        .call(
            "split_series",
            json!({ "photo_id": ids[5], "before": null }),
        )
        .unwrap();
    assert_eq!(split["before"], assigned(&ids[..8], json!(1)));
    assert_eq!(split["series"].as_array().unwrap().len(), 2);
    assert_eq!(split["series"][0]["photo_ids"], json!(ids[..4]));
    assert_eq!(split["series"][1]["photo_ids"], json!(ids[4..8]));
    assert_eq!(split["series"][0]["best_photo_id"], ids[2]);
    assert_eq!(split["series"][1]["best_photo_id"], ids[6]);
    assert_eq!(split["after"][0]["group"], 2);
    assert_eq!(split["after"][7]["group"], 3);
    assert_eq!(series(&world).len(), 2);

    // `before` may be left out.
    api.call("split_series", json!({ "photo_id": ids[5] }))
        .unwrap();
    assert_eq!(series(&world).len(), 3);
}

#[test]
fn a_split_at_a_photo_may_leave_a_single_one() {
    let (world, api, ids) = shoot();
    let split = api
        .call(
            "split_series",
            json!({ "photo_id": ids[2], "before": ids[1] }),
        )
        .unwrap();
    assert_eq!(split["series"][0]["series_id"], Value::Null);
    assert_eq!(split["series"][0]["photo_ids"], json!([ids[0]]));
    assert_eq!(split["series"][1]["photo_ids"], json!(ids[1..4]));
    assert_eq!(
        series(&world),
        [
            (ids[1..4].to_vec(), ids[2], true),
            (ids[4..8].to_vec(), ids[6], false)
        ]
    );
    // The single one still tells that the user put it there.
    let view = |id: i64| api.call("photo_series", json!({ "photo_id": id })).unwrap();
    assert_eq!(view(ids[0])["edited"], true);
    assert_eq!(view(ids[0])["series_id"], Value::Null);
    assert_eq!(view(ids[8])["edited"], false);
}

#[test]
fn resetting_returns_to_the_automatic_grouping() {
    let (world, api, ids) = shoot();
    let automatic = series(&world);
    api.call("merge_series", json!({ "photo_ids": [ids[0], ids[4]] }))
        .unwrap();
    let reset = api
        .call("reset_series", json!({ "photo_id": ids[7] }))
        .unwrap();
    assert_eq!(series(&world), automatic);
    assert_eq!(reset["before"], assigned(&ids[..8], json!(1)));
    assert_eq!(reset["after"], assigned(&ids[..8], Value::Null));
    assert_eq!(reset["series"].as_array().unwrap().len(), 2);
    // An automatic series has nothing to reset.
    let nothing = api
        .call("reset_series", json!({ "photo_id": ids[7] }))
        .unwrap();
    assert_eq!(nothing["before"], json!([]));
    assert_eq!(nothing["series"][0]["photo_ids"], json!(ids[4..8]));
}

#[test]
fn the_users_best_photo_stays_where_it_is_a_member() {
    let (_world, api, ids) = shoot();
    api.call("choose_best", json!({ "photo_id": ids[5], "best": true }))
        .unwrap();
    let merged = api
        .call("merge_series", json!({ "photo_ids": [ids[0], ids[4]] }))
        .unwrap();
    assert_eq!(merged["series"][0]["best_photo_id"], ids[5]);
    let split = api
        .call("split_series", json!({ "photo_id": ids[0] }))
        .unwrap();
    assert_eq!(split["series"][0]["best_photo_id"], ids[2]);
    assert_eq!(split["series"][1]["best_photo_id"], ids[5]);
}

#[test]
fn undated_photos_can_be_merged_and_come_last() {
    let (world, _, ids) = shoot();
    let undated = add(&world, 99, None);
    let api = Api::new(world.context()).unwrap();
    api.recompute_series().unwrap();
    let merged = api
        .call(
            "merge_series",
            json!({ "photo_ids": [undated, ids[4], ids[4]] }),
        )
        .unwrap();
    let mut expected = ids[4..8].to_vec();
    expected.push(undated);
    assert_eq!(merged["series"][0]["photo_ids"], json!(expected));
    assert_eq!(merged["series"][0]["series_id"], ids[4]);
}

#[test]
fn requests_that_make_no_sense_are_errors_and_change_nothing() {
    let (world, api, ids) = shoot();
    let automatic = series(&world);
    let cases = [
        (
            "merge_series",
            json!({ "photo_ids": [] }),
            ApiErrorCode::InvalidArguments,
        ),
        (
            "merge_series",
            json!({ "photo_ids": [ids[8]] }),
            ApiErrorCode::InvalidArguments,
        ),
        (
            "merge_series",
            json!({ "photo_ids": [ids[8], 999] }),
            ApiErrorCode::NotFound,
        ),
        (
            "split_series",
            json!({ "photo_id": 999 }),
            ApiErrorCode::NotFound,
        ),
        (
            "split_series",
            json!({ "photo_id": ids[8] }),
            ApiErrorCode::InvalidArguments,
        ),
        (
            "split_series",
            json!({ "photo_id": ids[1], "before": ids[0] }),
            ApiErrorCode::InvalidArguments,
        ),
        (
            "split_series",
            json!({ "photo_id": ids[1], "before": ids[5] }),
            ApiErrorCode::InvalidArguments,
        ),
        (
            "reset_series",
            json!({ "photo_id": 999 }),
            ApiErrorCode::NotFound,
        ),
        (
            "assign_series",
            json!({ "assignments": [{ "photo_id": 999, "group": 1 }] }),
            ApiErrorCode::NotFound,
        ),
        (
            "assign_series",
            json!({ "assignments": [{ "photo_id": ids[0], "group": 0 }] }),
            ApiErrorCode::InvalidArguments,
        ),
        (
            "photo_groups",
            json!({ "filter": { "sort": "quality_desc" } }),
            ApiErrorCode::InvalidArguments,
        ),
        (
            "photo_groups",
            json!({ "filter": { "sort": "captured_asc", "flat": true } }),
            ApiErrorCode::InvalidArguments,
        ),
    ];
    for (command, args, code) in cases {
        let err = api.call(command, args.clone()).unwrap_err();
        assert_eq!(err.code, code, "{command} {args}: {}", err.message);
    }
    assert_eq!(series(&world), automatic);
    // Undo still works for the photos that are left.
    let result = api
        .call(
            "assign_series",
            json!({ "assignments": [
                { "photo_id": ids[0], "group": 5 }, { "photo_id": 999, "group": 5 },
            ] }),
        )
        .unwrap();
    assert_eq!(result["after"], assigned(&ids[..1], json!(5)));
}

#[test]
fn a_key_is_never_reused_so_an_old_redo_cannot_land_in_another_series() {
    let (_world, api, ids) = shoot();
    let first = api
        .call("merge_series", json!({ "photo_ids": [ids[0], ids[8]] }))
        .unwrap();
    api.call("assign_series", json!({ "assignments": first["before"] }))
        .unwrap();
    let second = api
        .call("merge_series", json!({ "photo_ids": [ids[4], ids[8]] }))
        .unwrap();
    assert_ne!(first["after"][0]["group"], second["after"][0]["group"]);
}

#[test]
fn split_and_join_corrections_change_a_series_made_by_hand() {
    let (world, api, ids) = shoot();
    let edit = |id: i64, edit: &str| {
        api.call("edit_series", json!({ "photo_id": id, "edit": edit }))
            .unwrap()
    };
    api.call("merge_series", json!({ "photo_ids": [ids[0], ids[4]] }))
        .unwrap();
    let view = edit(ids[6], "split");
    assert_eq!(view["photo_ids"], json!([ids[6], ids[7]]));
    assert_eq!(
        (&view["edited"], &view["edit"]),
        (&json!(true), &Value::Null)
    );
    // It already starts its series.
    assert_eq!(edit(ids[6], "split")["photo_ids"], view["photo_ids"]);
    // Joining at the same photo puts the halves together again.
    assert_eq!(edit(ids[6], "join")["photo_ids"], json!(ids[..8]));
    assert_eq!(edit(ids[6], "join")["photo_ids"], json!(ids[..8]));
    // An automatic photo after a hand-made series joins it.
    assert_eq!(edit(ids[8], "join")["photo_ids"], json!(ids));
    assert_eq!(series(&world).len(), 1);
    assert!(world.catalog.series_edits().unwrap().is_empty());

    // Between automatic series corrections work as before.
    let (world, api, ids) = shoot();
    let view = api
        .call("edit_series", json!({ "photo_id": ids[4], "edit": "join" }))
        .unwrap();
    assert_eq!(view["photo_ids"], json!(ids[..8]));
    assert_eq!(
        (&view["edited"], &view["edit"]),
        (&json!(false), &json!("join"))
    );
    assert_eq!(world.catalog.series_edits().unwrap().len(), 1);
}

#[test]
fn joining_a_photo_between_those_of_another_series_moves_only_that_photo() {
    let (_world, api, ids) = shoot();
    // Every other photo of the first burst.
    let odd = [ids[0], ids[2], ids[4]];
    let keyed: Vec<Value> = ids[..5]
        .iter()
        .map(|id| json!({ "photo_id": id, "group": if odd.contains(id) { 1 } else { 2 } }))
        .collect();
    api.call("assign_series", json!({ "assignments": keyed }))
        .unwrap();
    let view = api
        .call("edit_series", json!({ "photo_id": ids[2], "edit": "join" }))
        .unwrap();
    assert_eq!(view["photo_ids"], json!([ids[1], ids[2], ids[3]]));
    let rest = api
        .call("photo_series", json!({ "photo_id": ids[0] }))
        .unwrap();
    assert_eq!(rest["photo_ids"], json!([ids[0], ids[4]]));
}

#[test]
fn manual_series_hold_in_pause_mode_and_leave_other_subjects_alone() {
    let (world, api, ids) = shoot();
    let mut settings = world.settings.load_settings().unwrap();
    settings.series.grouping = SeriesGrouping::Pause;
    world.settings.save_settings(&settings).unwrap();
    // A person walks through the first burst: photos 2 and 4 of it.
    for i in [1, 3] {
        world
            .catalog
            .store_analysis(
                PhotoId(ids[i]),
                crate::analysis::pose::PoseAnalyzer::ID,
                &json!({ "main": { "score": 0.9, "area": 0.3, "keypoints": [] } }),
            )
            .unwrap();
    }
    api.recompute_series().unwrap();
    let photos =
        |id: i64| api.call("photo_series", json!({ "photo_id": id })).unwrap()["photo_ids"].clone();
    let scene = photos(ids[0]);
    assert_eq!(photos(ids[1]), json!([ids[1], ids[3]]));
    let split = api
        .call(
            "split_series",
            json!({ "photo_id": ids[1], "before": ids[3] }),
        )
        .unwrap();
    assert_eq!(split["series"].as_array().unwrap().len(), 2);
    assert_eq!(photos(ids[1]), json!([]));
    assert_eq!(photos(ids[0]), scene);

    // A hand-made series is one leaf, whatever it holds.
    let merged = api
        .call("merge_series", json!({ "photo_ids": [ids[0], ids[1]] }))
        .unwrap();
    let members = merged["series"][0]["photo_ids"].clone();
    let view = api
        .call("photo_series", json!({ "photo_id": ids[0] }))
        .unwrap();
    assert_eq!(view["leaf_photo_ids"], members);
}
