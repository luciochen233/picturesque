//! Shows how a catalog's photos are grouped into series, how likely each
//! series is and how long regrouping takes; works on a copy of the
//! catalog, which stays as it is.
//!
//!     cargo run --release -p picturesque-infra --example eval_grouping -- \
//!         <catalog.sqlite> [--pause] [--tightness 0-100] [--splits] [--whole-seconds]
//!     cargo run --release -p picturesque-infra --example eval_grouping -- \
//!         --synthetic 10000
//!
//! `--splits` merges every two neighbouring series and checks that the
//! smart split finds the boundary between them again. `--whole-seconds`
//! drops the fractions of the capture times, as many cameras do.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Instant;

use chrono::{NaiveDate, Timelike};
use picturesque_app::analysis::clip::ClipAnalyzer;
use picturesque_app::analysis::similarity::SimilarityAnalyzer;
use picturesque_app::analysis::technical::TechnicalAnalyzer;
use picturesque_app::library::{PhotoQuery, PhotoSort, SuggestedReject};
use picturesque_app::ports::catalog::PhotoCatalog;
use picturesque_app::ports::events::{AppEvent, EventSink};
use picturesque_app::ports::settings::SettingsStore;
use picturesque_app::series::SeriesService;
use picturesque_app::settings::SeriesGrouping;
use picturesque_core::clip::Embedding;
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

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let flag = |name: &str| args.iter().any(|a| a == name);
    let value = |name: &str| {
        let at = args.iter().position(|a| a == name)?;
        args.get(at + 1)?.parse::<u32>().ok()
    };
    let work = tempfile::tempdir().unwrap();
    let copy = work.path().join("catalog.sqlite");
    let synthetic = value("--synthetic");
    if synthetic.is_none() {
        let source = args
            .first()
            .filter(|a| !a.starts_with("--"))
            .expect("usage: eval_grouping <catalog.sqlite> [options]");
        copy_catalog(Path::new(source), &copy);
        if flag("--whole-seconds") {
            let conn = rusqlite::Connection::open(&copy).unwrap();
            conn.execute(
                "UPDATE photo SET captured_local = substr(captured_local, 1, 19)",
                [],
            )
            .unwrap();
        }
    }
    let catalog = Arc::new(SqliteCatalog::open(&copy).unwrap());
    if let Some(count) = synthetic {
        fill(&catalog, count);
    }
    let mut settings = catalog.load_settings().unwrap();
    if flag("--pause") {
        settings.series.grouping = SeriesGrouping::Pause;
    }
    if let Some(tightness) = value("--tightness") {
        settings.series.tightness = tightness;
    }
    catalog.save_settings(&settings).unwrap();
    println!("{:?}", settings.series);

    let service = SeriesService::new(catalog.clone(), catalog.clone(), Arc::new(Silent));
    for run in ["first (stores the series)", "unchanged"] {
        let start = Instant::now();
        let series = service.recompute().unwrap();
        println!(
            "recompute, {run}: {series} series in {:.1?}",
            start.elapsed()
        );
    }
    let start = Instant::now();
    let groups = catalog
        .groups(&PhotoQuery {
            sort: Some(PhotoSort::CapturedAsc),
            ..Default::default()
        })
        .unwrap();
    println!(
        "photo_groups: {} runs in {:.1?}",
        groups.len(),
        start.elapsed()
    );

    let photos = catalog.all_photos().unwrap();
    let mut photos: Vec<_> = photos
        .iter()
        .map(|p| {
            let file = p.assets.image().or(p.assets.raw()).map(|a| &a.path);
            let name = file.and_then(|f| f.file_stem()).unwrap_or_default();
            let time = p.metadata.captured_at.map(|t| t.local);
            (time, p.id, name.to_string_lossy().into_owned())
        })
        .collect();
    photos.sort();
    if synthetic.is_none() {
        list(&service, &photos);
        let shown = catalog.query(&PhotoQuery {
            limit: Some(1_000),
            ..Default::default()
        });
        let count = |reason| {
            let photos = &shown.as_ref().unwrap().photos;
            photos
                .iter()
                .filter(|p| p.suggested_reject == Some(reason))
                .count()
        };
        println!(
            "suggested rejects: {} blurred, {} duplicates",
            count(SuggestedReject::Blurred),
            count(SuggestedReject::Duplicate)
        );
    }
    if flag("--splits") {
        splits(&service, &catalog, &photos);
    }
    if synthetic.is_some() {
        let ids: Vec<PhotoId> = photos.iter().map(|(_, id, _)| *id).collect();
        let start = Instant::now();
        service.merge(&ids[..2_000.min(ids.len())]).unwrap();
        println!("merge of 2,000 photos' series: {:.1?}", start.elapsed());
        let start = Instant::now();
        service.split(ids[0], None).unwrap();
        println!("smart split of it: {:.1?}", start.elapsed());
    }
}

type Shot = (Option<chrono::NaiveDateTime>, PhotoId, String);

fn copy_catalog(from: &Path, to: &Path) {
    std::fs::copy(from, to).unwrap();
    let wal = |p: &Path| PathBuf::from(format!("{}-wal", p.display()));
    if wal(from).exists() {
        std::fs::copy(wal(from), wal(to)).unwrap();
    }
}

/// Every series and single photo in capture order.
fn list(service: &SeriesService, photos: &[Shot]) {
    let names: HashMap<PhotoId, &str> = photos.iter().map(|(_, id, n)| (*id, &**n)).collect();
    let mut previous: Option<chrono::NaiveDateTime> = None;
    let mut done = std::collections::HashSet::new();
    let (mut series, mut singles) = (0, 0);
    for (time, id, name) in photos {
        let pause = match (previous, time) {
            (Some(p), Some(t)) => (*t - p).num_milliseconds() as f32 / 1000.0,
            _ => 0.0,
        };
        previous = *time;
        if !done.insert(*id) {
            continue;
        }
        let view = service.view(*id).unwrap();
        if view.series_id.is_none() {
            singles += 1;
            println!("{pause:8.2} s  {name} alone");
            continue;
        }
        series += 1;
        done.extend(view.photo_ids.iter().map(|p| PhotoId(*p)));
        let last = view.photo_ids.last().map(|p| names[&PhotoId(*p)]);
        println!(
            "{pause:8.2} s  {name} - {} ({:2})  likeliness {:.2}  best {}  {}",
            last.unwrap_or_default(),
            view.photo_ids.len(),
            view.likeliness.unwrap_or_default(),
            view.best_photo_id.map_or("-", |b| names[&PhotoId(b)]),
            view.settings_tag.unwrap_or_default(),
        );
    }
    println!("{series} series, {singles} single photos");
}

/// Merges neighbours two by two and splits them again.
fn splits(service: &SeriesService, catalog: &SqliteCatalog, photos: &[Shot]) {
    let mut runs: Vec<Vec<PhotoId>> = Vec::new();
    for (_, id, _) in photos {
        if runs.iter().any(|r| r.contains(id)) {
            continue;
        }
        let view = service.view(*id).unwrap();
        runs.push(match view.photo_ids.len() {
            0 => vec![*id],
            _ => view.photo_ids.iter().map(|p| PhotoId(*p)).collect(),
        });
    }
    let names: HashMap<PhotoId, &str> = photos.iter().map(|(_, id, n)| (*id, &**n)).collect();
    let mut found = 0;
    for pair in runs.windows(2) {
        let merged = service.merge(&[pair[0][0], pair[1][0]]).unwrap();
        let split = service.split(pair[0][0], None).unwrap();
        let start = PhotoId(split.series[1].photo_ids[0]);
        let right = start == pair[1][0];
        found += usize::from(right);
        println!(
            "{} + {}: likeliness {:.2}, split before {} {}",
            names[&pair[0][0]],
            names[&pair[1][0]],
            merged.series[0].likeliness.unwrap_or_default(),
            names[&start],
            if right { "" } else { "(not the boundary)" }
        );
        service.assign(&merged.before).unwrap();
    }
    assert!(catalog.series_assignments().unwrap().is_empty());
    println!("{found} of {} boundaries found again", runs.len() - 1);
}

/// `count` analyzed photos: bursts of scenes that drift slowly.
fn fill(catalog: &SqliteCatalog, count: u32) {
    let start = NaiveDate::from_ymd_opt(2026, 10, 12)
        .unwrap()
        .and_hms_opt(8, 0, 0)
        .unwrap()
        .with_nanosecond(120_000_000)
        .unwrap();
    let mut ms = 0i64;
    for n in 0..count {
        let i = i64::from(n);
        let scene = n / 12;
        ms += if n % 12 == 0 {
            4_000 + i * 7 % 9_000
        } else {
            90 + i % 5 * 20
        };
        let mut hash = [0u8; 32];
        hash[..4].copy_from_slice(&n.to_le_bytes());
        let id = catalog
            .insert_photo(&NewPhoto {
                metadata: CaptureMetadata {
                    captured_at: Some(CaptureTime::new(
                        start + chrono::Duration::milliseconds(ms),
                        None,
                    )),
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
        let look: Vec<f32> = (0..512u32)
            .map(|k| {
                let shared = ((k * 31) % 97) as f32 / 97.0;
                let own = ((k * 13 + scene * 101) % 89) as f32 / 89.0;
                let noise = ((k * 7 + n * 17) % 53) as f32 / 53.0;
                shared + 0.5 * own + 0.1 * noise - 0.8
            })
            .collect();
        let embedding = Embedding::new(&look).unwrap().encode();
        let phash = u64::from(scene).wrapping_mul(0x9e37_79b9_7f4a_7c15) ^ u64::from(n % 4);
        let results = [
            (
                ClipAnalyzer::ID,
                serde_json::json!({ "embedding": embedding, "aesthetic": 5.0 }),
            ),
            (
                SimilarityAnalyzer::ID,
                serde_json::to_value(Signature {
                    phash: Hash64(phash),
                })
                .unwrap(),
            ),
            (
                TechnicalAnalyzer::ID,
                serde_json::json!({
                    "sharpness": 0.8, "exposure": 0.8, "noise": 0.7, "overall": 0.8,
                    "laplacian_variance": 900.0 + (n * 37 % 500) as f32,
                    "highlights_clipped": 0.0, "shadows_clipped": 0.0,
                    "mean_brightness": 0.5, "noise_sigma": 1.0,
                }),
            ),
        ];
        for (analyzer, result) in results {
            catalog.store_analysis(id, analyzer, &result).unwrap();
        }
    }
}
