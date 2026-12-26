//! Photo rules, camera and lens names and file formats against the SQLite
//! catalog, and how long the background critic's plan takes.

use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

use picturesque_app::analysis::faces::FaceAnalyzer;
use picturesque_app::api::{Api, AppContext};
use picturesque_app::critic::stored_as;
use picturesque_app::library::PhotoQuery;
use picturesque_app::ports::catalog::{AnalyzerId, PhotoCatalog, PhotoScore, StoredSeries};
use picturesque_app::ports::events::{AppEvent, EventSink};
use picturesque_app::ports::projects::ProjectStore;
use picturesque_app::ports::settings::SettingsStore;
use picturesque_app::rules::RuleMatcher;
use picturesque_app::settings::{CriticPreset, FileFormat, PhotoRule, Settings};
use picturesque_core::decision::{Decision, Flag, Rating};
use picturesque_core::hash::ContentHash;
use picturesque_core::media::MediaFormat;
use picturesque_core::metadata::{Camera, CaptureMetadata, Exposure, ExposureTime};
use picturesque_core::photo::{Asset, NewPhoto, PhotoAssets, PhotoId};
use picturesque_core::ranking::Ranked;
use picturesque_core::series::Subject;
use picturesque_infra::catalog::SqliteCatalog;
use serde_json::{Value, json};

const Z8: Option<(&str, &str)> = Some(("NIKON CORPORATION", "NIKON Z 8"));
const Z50: Option<(&str, &str)> = Some(("NIKON CORPORATION", "NIKON Z 50"));
const IPHONE: Option<(&str, &str)> = Some(("Apple", "iPhone 16 Pro"));

fn add(
    c: &SqliteCatalog,
    camera: Option<(&str, &str)>,
    lens: Option<&str>,
    exposure: Exposure,
    formats: &[MediaFormat],
) {
    let n = c.photo_count().unwrap() as u8 + 1;
    let assets = formats
        .iter()
        .enumerate()
        .map(|(i, format)| Asset {
            format: *format,
            path: PathBuf::from(format!("{n}.{i}")),
            size: 1,
            hash: ContentHash::from_bytes([n * 8 + i as u8; 32]),
        })
        .collect();
    c.insert_photo(&NewPhoto {
        metadata: CaptureMetadata {
            camera: camera.map(|(make, model)| Camera::new(make, model)),
            lens: lens.map(str::to_owned),
            exposure,
            ..Default::default()
        },
        assets: PhotoAssets::new(assets).unwrap(),
    })
    .unwrap();
}

/// Six photos:
///
/// 1. Z 8, 50 mm, ISO 100, 1/250 s, f/2.8; RAW+JPEG; picked, 5 stars
/// 2. Z 8, 150 mm, ISO 3200; RAW; 3 stars; behind 1 in their series
/// 3. Z 50, 24 mm; JPEG; auto-picked
/// 4. iPhone, 7 mm; HEIC; rejected; two faces
/// 5. says nothing; PNG; no faces
/// 6. says nothing; JPEG; not analyzed
fn library() -> SqliteCatalog {
    let c = SqliteCatalog::open_in_memory().unwrap();
    let mm = |focal: f32| Exposure {
        focal_length_mm: Some(focal),
        ..Default::default()
    };
    let bright = Exposure {
        iso: Some(100),
        f_number: Some(2.8),
        exposure_time: Some(ExposureTime {
            numerator: 1,
            denominator: 250,
        }),
        ..mm(50.0)
    };
    let dark = Exposure {
        iso: Some(3200),
        ..mm(150.0)
    };
    let (raw, jpeg) = (MediaFormat::Raw, MediaFormat::Jpeg);
    add(&c, Z8, Some("NIKKOR Z 50mm f/1.8 S"), bright, &[raw, jpeg]);
    add(&c, Z8, Some("NIKKOR Z 150mm f/2.8"), dark, &[raw]);
    add(&c, Z50, Some("NIKKOR Z 24-70mm f/4 S"), mm(24.0), &[jpeg]);
    add(&c, IPHONE, None, mm(7.0), &[MediaFormat::Heif]);
    add(&c, None, None, Exposure::default(), &[MediaFormat::Png]);
    add(&c, None, None, Exposure::default(), &[jpeg]);
    for (id, flag, stars) in [
        (1, Flag::Pick, 5),
        (2, Flag::Unflagged, 3),
        (4, Flag::Reject, 0),
    ] {
        let rating = Rating::new(stars).unwrap();
        c.set_decision(PhotoId(id), Decision { flag, rating })
            .unwrap();
    }
    c.replace_series(&[pair(1, 2)]).unwrap();
    let score = |id, faces, keeper| PhotoScore {
        id: PhotoId(id),
        score: 0.5,
        aesthetic: None,
        critique: None,
        eyes_closed: None,
        faces,
        keeper,
        reject: None,
    };
    c.replace_scores(&[score(3, 0, true), score(4, 2, false), score(5, 0, false)])
        .unwrap();
    for id in 1..=5 {
        c.store_analysis(PhotoId(id), FaceAnalyzer::ID, &json!({}))
            .unwrap();
    }
    c
}

/// A series of two; the first is its best.
fn pair(best: i64, other: i64) -> StoredSeries {
    let members = vec![PhotoId(best), PhotoId(other)];
    StoredSeries {
        group: members[0],
        group_start: None,
        group_members: members.clone(),
        subject: Subject::Other,
        pose: None,
        view: 1,
        tag: String::new(),
        ranking: members
            .iter()
            .map(|id| Ranked {
                id: *id,
                score: None,
            })
            .collect(),
        best: members[0],
        best_chosen: false,
        likeliness: None,
        edited: false,
        members,
    }
}

fn matching(c: &SqliteCatalog, any: &Value) -> Vec<i64> {
    let rule: PhotoRule = serde_json::from_value(json!({ "any": any })).unwrap();
    let photos = RuleMatcher::new(c).photos(&rule).unwrap();
    let mut ids: Vec<i64> = match photos {
        Some(photos) => photos.into_iter().map(|id| id.0).collect(),
        None => (1..=6).collect(),
    };
    ids.sort_unstable();
    ids
}

#[test]
fn every_condition_matches_the_photos_that_say_so() {
    let c = library();
    let project = c
        .create_project(None, &[PhotoId(2), PhotoId(5)], false, 0)
        .unwrap();
    let setting = |setting: &str, range: Value| {
        let mut condition = json!({ "kind": "setting", "setting": setting });
        for (end, value) in range.as_object().unwrap() {
            condition[end] = value.clone();
        }
        condition
    };
    let cases = [
        (json!({ "kind": "flag", "flag": "picked" }), vec![1]),
        (json!({ "kind": "flag", "flag": "auto_picked" }), vec![3]),
        (
            json!({ "kind": "flag", "flag": "unflagged" }),
            vec![2, 3, 5, 6],
        ),
        (json!({ "kind": "rating", "min": 3 }), vec![1, 2]),
        (json!({ "kind": "rating", "min": 4 }), vec![1]),
        // The best of its series, or in none.
        (json!({ "kind": "best" }), vec![1, 3, 4, 5, 6]),
        // A pair is both.
        (json!({ "kind": "format", "format": "raw" }), vec![1, 2]),
        (json!({ "kind": "format", "format": "jpeg" }), vec![1, 3, 6]),
        (json!({ "kind": "format", "format": "png" }), vec![5]),
        (json!({ "kind": "format", "format": "heif" }), vec![4]),
        (json!({ "kind": "format", "format": "webp" }), vec![]),
        (json!({ "kind": "camera", "name": "z8" }), vec![1, 2]),
        (json!({ "kind": "camera", "name": "z5" }), vec![]),
        (json!({ "kind": "camera", "name": "nikon" }), vec![1, 2, 3]),
        (json!({ "kind": "camera", "name": "iphone" }), vec![4]),
        (json!({ "kind": "lens", "name": "50mm" }), vec![1]),
        (json!({ "kind": "lens", "name": "24-70" }), vec![3]),
        (setting("iso", json!({ "min": 800 })), vec![2]),
        (setting("shutter", json!({ "max": 0.01 })), vec![1]),
        (setting("aperture", json!({ "max": 4 })), vec![1]),
        // 50 mm and wider.
        (setting("focal_length", json!({ "max": 50 })), vec![1, 3, 4]),
        (
            setting("focal_length", json!({ "min": 20, "max": 50 })),
            vec![1, 3],
        ),
        (json!({ "kind": "faces", "min": 1 }), vec![4]),
        // Not those nobody looked at yet.
        (json!({ "kind": "faces", "max": 0 }), vec![1, 2, 3, 5]),
        (
            json!({ "kind": "faces", "min": 0, "max": 2 }),
            vec![1, 2, 3, 4, 5],
        ),
        (json!({ "kind": "project", "id": project }), vec![2, 5]),
        (json!({ "kind": "project", "id": project + 1 }), vec![]),
    ];
    for (condition, photos) in cases {
        let rule = json!([{ "all": [condition] }]);
        assert_eq!(matching(&c, &rule), photos, "{condition}");
    }
}

#[test]
fn a_group_needs_all_its_conditions_and_a_rule_any_group() {
    let c = library();
    let z8 = json!({ "kind": "camera", "name": "Z 8" });
    let iphone = json!({ "kind": "camera", "name": "iPhone" });
    let picked = json!({ "kind": "flag", "flag": "picked" });
    let png = json!({ "kind": "format", "format": "png" });
    let wide = json!({ "kind": "setting", "setting": "focal_length", "max": 50 });
    let cases = [
        // No groups: every photo.
        (json!([]), vec![1, 2, 3, 4, 5, 6]),
        (json!([{ "all": [z8, picked] }]), vec![1]),
        (json!([{ "all": [z8, iphone] }]), vec![]),
        (json!([{ "all": [z8, iphone, wide] }]), vec![]),
        (json!([{ "all": [z8] }, { "all": [picked] }]), vec![1, 2]),
        (
            json!([{ "all": [picked, wide] }, { "all": [iphone, wide] }, { "all": [png] }]),
            vec![1, 4, 5],
        ),
    ];
    for (any, photos) in cases {
        assert_eq!(matching(&c, &any), photos, "{any}");
    }
}

/// The new filters work wherever photos are listed or counted, also where a
/// series is stacked behind its best photo that matches.
#[test]
fn names_and_formats_filter_the_library_too() {
    let c = library();
    let named = |camera: &str| PhotoQuery {
        camera_name: Some(camera.into()),
        ..Default::default()
    };
    let lens = |lens: &str| PhotoQuery {
        lens_name: Some(lens.into()),
        ..Default::default()
    };
    let formats = |formats: &[FileFormat]| PhotoQuery {
        formats: Some(formats.to_vec()),
        ..Default::default()
    };
    let stacked = |query: PhotoQuery| PhotoQuery {
        collapse_series: Some(true),
        ..query
    };
    use FileFormat::{Jpeg, Png, Raw};
    // (query, photos with the size of their stack)
    let cases = [
        (named("z8"), vec![(1, 0), (2, 0)]),
        (named(" - "), vec![]),
        (stacked(named("z8")), vec![(1, 2)]),
        (stacked(named("nikon")), vec![(1, 2), (3, 0)]),
        // 1 does not match, so 2 stands for the series.
        (stacked(lens("150mm")), vec![(2, 1)]),
        (lens("z 50"), vec![(1, 0)]),
        (formats(&[Raw, Png]), vec![(1, 0), (2, 0), (5, 0)]),
        (stacked(formats(&[Raw])), vec![(1, 2)]),
        (stacked(formats(&[Jpeg])), vec![(1, 1), (3, 0), (6, 0)]),
        // None chosen: no filter.
        (
            formats(&[]),
            vec![(1, 0), (2, 0), (3, 0), (4, 0), (5, 0), (6, 0)],
        ),
    ];
    for (query, photos) in cases {
        let page = c.query(&query).unwrap();
        let mut listed: Vec<_> = page.photos.iter().map(|p| (p.id, p.stack_size)).collect();
        listed.sort_unstable();
        assert_eq!(listed, photos, "{query:?}");
        assert_eq!(c.facets(Some(&query)).unwrap().total, photos.len());
        // Every match, whatever the page size.
        let query = PhotoQuery {
            limit: Some(1),
            ..query
        };
        assert_eq!(c.matching_photos(&query).unwrap().len(), photos.len());
    }
}

#[test]
fn says_which_critiques_are_current() {
    let c = library();
    let style = stored_as(CriticPreset::Amateur);
    let critique = |model: &str, rubric: &str| json!({ "model": model, "rubric": rubric, "critique": { "rating": 5 } });
    for (id, analyzer, result) in [
        (1, style, critique("m", "r")),
        (2, style, critique("other", "r")),
        (3, style, critique("m", "other")),
        (4, style, json!({})),
        (5, stored_as(CriticPreset::Professional), critique("m", "r")),
    ] {
        c.store_analysis(PhotoId(id), analyzer, &result).unwrap();
    }
    // Asked to analyze again, they stay what they are.
    c.mark_analysis_stale(None).unwrap();
    let mut photos = c.critiques_by(style, "m", "r", None).unwrap();
    photos.sort_unstable();
    let photos: Vec<_> = photos
        .into_iter()
        .map(|(id, current)| (id.0, current))
        .collect();
    assert_eq!(photos, [(1, true), (2, false), (3, false), (4, false)]);
    // One without the translation asked for is not current either.
    let mut translated = critique("m", "r");
    translated["translations"] = json!({ "zh-Hans": { "summary": "好" } });
    c.store_analysis(PhotoId(2), style, &translated).unwrap();
    for (language, current) in [
        (None, vec![1, 2]),
        (Some("zh-Hans"), vec![2]),
        (Some("uk"), vec![]),
    ] {
        let mut photos = c.critiques_by(style, "m", "r", language).unwrap();
        photos.retain(|(_, current)| *current);
        photos.sort_unstable();
        let photos: Vec<_> = photos.into_iter().map(|(id, _)| id.0).collect();
        assert_eq!(photos, current, "{language:?}");
    }
    let mut photos = c.analyzed_photos(style).unwrap();
    photos.sort_unstable();
    assert_eq!(photos, [1, 2, 3, 4].map(PhotoId));
    let newer = AnalyzerId {
        version: style.version + 1,
        ..style
    };
    assert!(c.analyzed_photos(newer).unwrap().is_empty());
}

struct Silent;

impl EventSink for Silent {
    fn emit(&self, _: &AppEvent) {}
}

/// 50,000 photos in series of four, analyzed (each result `size` bytes) and
/// half of them critiqued in every style.
fn large(dir: &std::path::Path, size: usize) -> Arc<SqliteCatalog> {
    let path = dir.join("catalog.sqlite");
    drop(SqliteCatalog::open(&path).unwrap());
    let conn = rusqlite::Connection::open(&path).unwrap();
    conn.execute_batch(&format!(
        "PRAGMA synchronous = OFF;
         BEGIN;
         CREATE TEMP TABLE n AS WITH RECURSIVE c(i) AS
             (SELECT 1 UNION ALL SELECT i + 1 FROM c WHERE i < 50000) SELECT i FROM c;
         INSERT INTO photo (id, captured_local, camera_make, camera_model, lens, iso, focal_length_mm)
             SELECT i, strftime('%Y-%m-%dT%H:%M:%S', 1700000000 + (i / 4) * 5000 + i % 4, 'unixepoch'),
                 CASE i % 3 WHEN 0 THEN 'Apple' ELSE 'NIKON CORPORATION' END,
                 CASE i % 3 WHEN 0 THEN 'iPhone 16 Pro' WHEN 1 THEN 'NIKON Z 8' ELSE 'NIKON Z 50' END,
                 'NIKKOR Z ' || (i % 40) || 'mm', 100 * (i % 30), i % 200 FROM n;
         INSERT INTO asset (photo_id, role, format, path, size, hash)
             SELECT i, 'image', CASE i % 5 WHEN 0 THEN 'png' ELSE 'jpeg' END, i || '.jpg', 1,
                 CAST(printf('%032d', i) AS BLOB) FROM n;
         INSERT INTO decision (photo_id, flag, rating)
             SELECT i, CASE i % 9 WHEN 0 THEN 'reject' WHEN 1 THEN 'pick' ELSE 'unflagged' END, i % 6
             FROM n WHERE i % 2 = 0;
         INSERT INTO photo_score (photo_id, score, faces, keeper) SELECT i, 0.5, i % 4, i % 3 = 0 FROM n;
         INSERT INTO analysis (photo_id, analyzer, version, result)
             SELECT i, a.name, a.version, json_object('x', printf('%0{size}d', i)) FROM n,
                 (SELECT 'clip' AS name, 0 AS version UNION SELECT 'technical', 0
                  UNION SELECT 'faces', {}) a;
         INSERT INTO analysis (photo_id, analyzer, version, result)
             SELECT i, 'critique:' || s.name, 1, json_object('model', 'm', 'rubric', 'r', 'critique',
                 json_object('rating', 5, 'summary', printf('%0{critique}d', i))) FROM n,
                 (SELECT 'professional' AS name UNION SELECT 'amateur' UNION SELECT 'beginner'
                  UNION SELECT 'backup') s WHERE i % 2 = 0;
         COMMIT;",
        FaceAnalyzer::ID.version,
        critique = size.min(1400),
    ))
    .unwrap();
    drop(conn);
    Arc::new(SqliteCatalog::open(&path).unwrap())
}

fn api(catalog: &Arc<SqliteCatalog>, cache: &std::path::Path) -> Api {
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
        events: Arc::new(Silent),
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

/// Best of three: shared machines pause processes at random.
fn best(run: impl Fn()) -> Duration {
    let time = || {
        let start = Instant::now();
        run();
        start.elapsed()
    };
    (0..3).map(|_| time()).min().unwrap()
}

/// The background critic works out its plan before every critique, and the
/// settings count a rule's photos while it is edited.
#[test]
fn rules_and_the_critics_plan_are_fast_in_a_large_library() {
    // About what embeddings take: `PICTURESQUE_RESULT_BYTES=4000`.
    let size = std::env::var("PICTURESQUE_RESULT_BYTES")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(100);
    let dir = tempfile::tempdir().unwrap();
    let c = large(dir.path(), size);
    for condition in [
        json!({ "kind": "flag", "flag": "picked" }),
        json!({ "kind": "flag", "flag": "auto_picked" }),
        json!({ "kind": "rating", "min": 3 }),
        json!({ "kind": "best" }),
        json!({ "kind": "format", "format": "png" }),
        json!({ "kind": "camera", "name": "z8" }),
        json!({ "kind": "lens", "name": "24mm" }),
        json!({ "kind": "setting", "setting": "focal_length", "max": 50 }),
        json!({ "kind": "faces", "max": 0 }),
        json!({ "kind": "project", "id": 1 }),
    ] {
        let rule = json!({ "any": [{ "all": [condition] }] });
        let rule: PhotoRule = serde_json::from_value(rule).unwrap();
        let time = best(|| {
            RuleMatcher::new(&*c).photos(&rule).unwrap();
        });
        println!("{condition}: {time:?}");
        assert!(time.as_millis() < 500, "{condition}: {time:?}");
    }

    let rule = |any: Value| json!({ "any": any });
    let settings: Settings = serde_json::from_value(json!({ "critic": {
        "enabled": true, "background": true, "styles": [
            { "style": "professional", "run": true, "photos": rule(json!([])) },
            { "style": "amateur", "run": true, "photos": rule(json!([
                { "all": [{ "kind": "flag", "flag": "picked" }] },
                { "all": [{ "kind": "rating", "min": 4 }, { "kind": "best" }] },
            ])) },
            { "style": "beginner", "run": true, "photos": rule(json!([
                { "all": [{ "kind": "camera", "name": "iphone" }] },
            ])) },
            { "style": "backup", "run": true, "photos": rule(json!([
                { "all": [{ "kind": "best" },
                    { "kind": "setting", "setting": "focal_length", "max": 50 }] },
            ])) },
        ] } }))
    .unwrap();
    c.save_settings(&settings).unwrap();
    let api = api(&c, dir.path());
    let start = Instant::now();
    let series = api.recompute_series().unwrap();
    println!("{series} series in {:?}", start.elapsed());
    let status = || api.call("background_critique_status", Value::Null).unwrap();
    // The first one reads the critiques.
    let start = Instant::now();
    status();
    println!("the first plan: {:?}", start.elapsed());
    let time = best(|| {
        status();
    });
    println!("a plan of 4 styles: {time:?}");
    assert_eq!(status()["styles"].as_array().unwrap().len(), 4);
    assert!(time.as_millis() < 2000, "{time:?}");
}
