use std::path::PathBuf;

use chrono::NaiveDate;
use picturesque_core::media::MediaFormat;
use picturesque_core::metadata::{CaptureMetadata, CaptureTime, Exposure};
use picturesque_core::photo::{Asset, NewPhoto, PhotoAssets, PhotoId};
use serde_json::{Value, json};

use super::*;
use crate::api::{Api, ApiErrorCode};
use crate::critic::stored_as;
use crate::settings::CriticPreset;
use crate::testing::{FakeMetadata, MemFs, TestWorld, fake_hash};

fn world() -> TestWorld {
    TestWorld::new(MemFs::new(), FakeMetadata::default())
}

/// A photo taken `days` before 2026-10-01 at the given ISO.
fn add_photo(world: &TestWorld, name: &str, days: i64, iso: u32) -> PhotoId {
    let taken = NaiveDate::from_ymd_opt(2026, 10, 1)
        .unwrap()
        .and_hms_opt(12, 0, 0)
        .unwrap()
        - chrono::Duration::days(days);
    world
        .catalog
        .insert_photo(&NewPhoto {
            metadata: CaptureMetadata {
                captured_at: Some(CaptureTime::new(taken, None)),
                exposure: Exposure {
                    iso: Some(iso),
                    ..Default::default()
                },
                ..Default::default()
            },
            assets: PhotoAssets::new(vec![Asset {
                format: MediaFormat::Jpeg,
                path: PathBuf::from(name),
                size: 1,
                hash: fake_hash(name.as_bytes()),
            }])
            .unwrap(),
        })
        .unwrap()
}

fn critique(world: &TestWorld, id: PhotoId, critique: Value) {
    critique_as(world, CriticPreset::Professional, id, critique);
}

fn critique_as(world: &TestWorld, style: CriticPreset, id: PhotoId, critique: Value) {
    world
        .catalog
        .store_analysis(
            id,
            stored_as(style),
            &json!({ "model": "m", "rubric": "r", "critique": critique }),
        )
        .unwrap();
}

/// The insights in the style the tests' critiques are in.
fn insights(world: &TestWorld) -> LibraryInsights {
    library_insights(&*world.catalog, CriticPreset::Professional, "en").unwrap()
}

/// The photos and ratings of a row.
fn row(photos: &[RatedPhoto]) -> Vec<(i64, f32)> {
    photos.iter().map(|p| (p.photo_id, p.rating)).collect()
}

#[test]
fn a_library_without_critiques_has_empty_insights() {
    let w = world();
    add_photo(&w, "a.jpg", 0, 100);

    let i = insights(&w);

    assert_eq!((i.critiques, i.with_issues, i.min_critiques), (0, 0, 10));
    assert_eq!(
        (i.as_of, i.mean_rating, i.weighted_rating),
        (None, None, None)
    );
    assert!(i.issues.is_empty() && i.trend.is_empty() && i.habits.is_empty());
    assert!(i.styles.is_empty() && i.highest.is_empty() && i.lowest.is_empty());
}

#[test]
fn photos_without_a_capture_date_have_no_as_of_and_no_trend() {
    let w = world();
    let id = w
        .catalog
        .insert_photo(&NewPhoto {
            metadata: CaptureMetadata::default(),
            assets: PhotoAssets::new(vec![Asset {
                format: MediaFormat::Jpeg,
                path: PathBuf::from("undated.jpg"),
                size: 1,
                hash: fake_hash(b"undated"),
            }])
            .unwrap(),
        })
        .unwrap();
    critique(
        &w,
        id,
        json!({ "rating": 5.0, "summary": "s", "issues": ["focus"] }),
    );

    let i = insights(&w);

    assert_eq!((i.critiques, i.as_of), (1, None));
    assert!(i.trend.is_empty());
    assert_eq!(i.issues[0].issue, Issue::Focus);
}

#[test]
fn stored_critiques_become_issues_trend_and_examples() {
    let w = world();
    let recent = add_photo(&w, "recent.jpg", 0, 6400);
    let older = add_photo(&w, "older.jpg", 400, 100);
    let before_v4 = add_photo(&w, "old-prompt.jpg", 10, 100);
    let unrated = add_photo(&w, "unrated.jpg", 5, 100);
    critique(
        &w,
        recent,
        json!({ "rating": 3.0, "summary": "s", "issues": ["noise", "unknown_kind", "noise"] }),
    );
    critique(
        &w,
        older,
        json!({ "rating": 8.0, "summary": "s", "issues": ["focus", "noise"] }),
    );
    // A critique from before prompt version 4 has no `issues`.
    critique(&w, before_v4, json!({ "rating": 7.0, "summary": "s" }));
    critique(&w, unrated, json!({ "summary": "s" }));

    let i = insights(&w);

    assert_eq!((i.critiques, i.with_issues), (3, 2));
    assert_eq!(i.as_of.as_deref(), Some("2026-10-01"));
    assert!((i.mean_rating.unwrap() - 6.0).abs() < 1e-5);
    // Noise is in both critiques with categories, focus in one; unknown
    // categories and repeats are dropped.
    let issues: Vec<_> = i.issues.iter().map(|s| (s.issue, s.count)).collect();
    assert_eq!(issues, [(Issue::Noise, 2), (Issue::Focus, 1)]);
    // The recent, low-rated photo is the clearest example of noise.
    assert_eq!(i.issues[0].examples, [recent.0, older.0]);
    let quarters: Vec<_> = i.trend.iter().map(|q| q.quarter.as_str()).collect();
    assert_eq!(quarters, ["2025-Q3", "2026-Q3", "2026-Q4"]);
    // 8, then 7, then 3: getting worse.
    assert!(i.trend_slope.unwrap() < 0.0, "{:?}", i.trend_slope);
}

#[test]
fn the_command_serializes_the_shape_and_refuses_unknown_arguments() {
    let w = world();
    let id = add_photo(&w, "a.jpg", 0, 100);
    critique(
        &w,
        id,
        json!({ "rating": 4.0, "summary": "s", "issues": ["exposure"] }),
    );
    let api = Api::new(w.context()).unwrap();

    let v = api.call("library_insights", Value::Null).unwrap();

    assert_eq!(v["critiques"], 1);
    assert_eq!(v["issues"][0]["issue"], "exposure");
    assert_eq!(v["issues"][0]["examples"], json!([id.0]));
    assert_eq!(v["trend"][0]["quarter"], "2026-Q4");
    assert_eq!(v["half_life_days"], 365.0);
    let err = api.call("library_insights", json!({ "x": 1 })).unwrap_err();
    assert_eq!(err.code, ApiErrorCode::InvalidArguments);
}

#[test]
fn the_command_is_about_the_main_style_unless_another_is_named() {
    let w = world();
    let id = add_photo(&w, "a.jpg", 0, 100);
    let named = json!({ "rating": 4.0, "summary": "s", "issues": ["focus"] });
    critique_as(&w, CriticPreset::Beginner, id, named.clone());
    critique_as(&w, CriticPreset::Amateur, id, named);
    let api = Api::new(w.context()).unwrap();
    let main = json!({ "critic": { "preset": "beginner" } });
    api.call("update_settings", main).unwrap();

    // (arguments, the style, its critiques)
    let cases = [
        (Value::Null, "beginner", 1),
        (json!({}), "beginner", 1),
        (json!({ "style": null }), "beginner", 1),
        (json!({ "style": "amateur" }), "amateur", 1),
        // Without critiques of its own it still says which styles have some.
        (json!({ "style": "backup" }), "backup", 0),
    ];
    for (args, style, critiques) in cases {
        let v = api.call("library_insights", args.clone()).unwrap();
        assert_eq!(
            (&v["style"], &v["critiques"]),
            (&json!(style), &json!(critiques)),
            "{args}"
        );
        assert_eq!(
            v["styles"],
            json!([
                { "style": "amateur", "critiques": 1 },
                { "style": "beginner", "critiques": 1 },
            ]),
            "{args}"
        );
    }

    let bad = json!({ "style": "poetic" });
    let err = api.call("library_insights", bad).unwrap_err();
    assert_eq!(err.code, ApiErrorCode::InvalidArguments);
    for word in ["library_insights", "poetic", "professional", "backup"] {
        assert!(err.message.contains(word), "{}", err.message);
    }
}

#[test]
fn styles_are_counted_apart_and_in_their_own_order() {
    let w = world();
    let ids: Vec<_> = (0..3)
        .map(|i| add_photo(&w, &format!("{i}.jpg"), i, 100))
        .collect();
    let plain = |rating: f32| json!({ "rating": rating, "summary": "s" });
    critique_as(&w, CriticPreset::Backup, ids[0], plain(0.0));
    critique_as(&w, CriticPreset::Backup, ids[1], plain(9.0));
    critique(&w, ids[2], plain(5.0));
    // Without a rating it says nothing.
    critique(&w, ids[0], json!({ "summary": "s" }));

    let i = insights(&w);

    let styles: Vec<_> = i.styles.iter().map(|s| (s.style, s.critiques)).collect();
    assert_eq!(
        styles,
        [(CriticPreset::Professional, 1), (CriticPreset::Backup, 2)]
    );
    assert_eq!((i.critiques, i.mean_rating), (1, Some(5.0)));
}

#[test]
fn the_highest_and_lowest_rated_photos_come_with_their_summary() {
    let w = world();
    let ids: Vec<_> = [6.0, 9.5, 2.0, 3.5]
        .into_iter()
        .enumerate()
        .map(|(i, rating)| {
            let id = add_photo(&w, &format!("{i}.jpg"), i as i64, 100);
            let summary = format!("Rated {rating}.");
            critique(&w, id, json!({ "rating": rating, "summary": summary }));
            id.0
        })
        .collect();

    let i = insights(&w);

    assert_eq!(row(&i.highest), [(ids[1], 9.5), (ids[0], 6.0)]);
    assert_eq!(row(&i.lowest), [(ids[2], 2.0), (ids[3], 3.5)]);
    assert_eq!(i.highest[0].summary, "Rated 9.5.");
    assert_eq!(i.lowest[0].summary, "Rated 2.");
}

#[test]
fn backup_critiques_rate_from_zero_and_name_no_problems() {
    let w = world();
    let ids: Vec<_> = (0..12)
        .map(|i| {
            let id = add_photo(&w, &format!("{i}.jpg"), i, 6400);
            // A model that names problems all the same is not believed.
            let kept = json!({ "rating": i % 4, "summary": "s", "issues": ["noise"] });
            critique_as(&w, CriticPreset::Backup, id, kept);
            id.0
        })
        .collect();

    let i = library_insights(&*w.catalog, CriticPreset::Backup, "en").unwrap();

    assert_eq!((i.critiques, i.with_issues), (12, 0));
    assert_eq!(i.mean_rating, Some(1.5));
    assert!(i.issues.is_empty() && i.habits.is_empty() && i.advice.is_empty());
    assert!(!i.trend.is_empty());
    // Three out of ten is the most here, but nothing to keep for that.
    assert!(i.highest.is_empty());
    let lowest: Vec<_> = [0, 4, 8, 1, 5, 9]
        .into_iter()
        .map(|at| (ids[at], (at % 4) as f32))
        .collect();
    assert_eq!(row(&i.lowest), lowest);
}

#[test]
fn a_photo_worth_keeping_never_could_go() {
    let w = world();
    let ids: Vec<_> = [10.0, 9.0, 6.0, 5.0]
        .into_iter()
        .enumerate()
        .map(|(i, rating)| {
            let id = add_photo(&w, &format!("{i}.jpg"), i as i64, 100);
            let kept = json!({ "rating": rating, "summary": "s" });
            critique_as(&w, CriticPreset::Backup, id, kept);
            id.0
        })
        .collect();

    let i = library_insights(&*w.catalog, CriticPreset::Backup, "en").unwrap();

    assert_eq!(row(&i.highest), [(ids[0], 10.0), (ids[1], 9.0)]);
    assert!(i.lowest.is_empty());
}

#[test]
fn photos_that_no_longer_exist_are_left_out() {
    let w = world();
    let ids: Vec<_> = (0..6)
        .map(|i| {
            let id = add_photo(&w, &format!("{i}.jpg"), i, 100);
            let named = json!({ "rating": 2 * i, "summary": "s", "issues": ["focus"] });
            critique(&w, id, named);
            id
        })
        .collect();
    critique_as(&w, CriticPreset::Backup, ids[0], json!({ "rating": 1.0 }));
    // The highest and the lowest rated photo go; their critiques stay.
    let gone = [ids[0], ids[5]];
    let mut photos = w.catalog.photos.lock().unwrap();
    photos.retain(|p| !gone.contains(&p.id));
    drop(photos);

    let i = insights(&w);

    assert_eq!((i.critiques, i.issues[0].count), (4, 4));
    assert_eq!(i.styles.len(), 1);
    let shown: Vec<_> = row(&i.highest).into_iter().chain(row(&i.lowest)).collect();
    assert_eq!(
        shown,
        [
            (ids[4].0, 8.0),
            (ids[3].0, 6.0),
            (ids[1].0, 2.0),
            (ids[2].0, 4.0)
        ]
    );
    assert!(
        !i.issues[0]
            .examples
            .iter()
            .any(|id| gone.contains(&PhotoId(*id)))
    );
}

#[test]
fn the_example_photos_are_described_in_the_language_in_use() {
    let stored = json!({
        "critique": { "summary": "Warm light." },
        "translations": { "zh-Hans": { "summary": "光线温暖。" } },
    });
    for (language, summary) in [
        ("en", "Warm light."),
        ("zh-Hans", "光线温暖。"),
        ("uk", "Warm light."),
    ] {
        assert_eq!(
            crate::critic::stored_summary(&stored, language),
            Some(summary)
        );
    }
}
