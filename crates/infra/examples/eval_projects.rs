//! Shows which projects a catalog's photos suggest, how likely each is and
//! how long that takes; works on a copy of the catalog, which stays as it
//! is.
//!
//!     cargo run --release -p picturesque-infra --example eval_projects -- \
//!         <catalog.sqlite> [--repeat <n>]
//!
//! `--repeat` adds the photos again n times, ten days apart, to time a big
//! library.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Instant;

use picturesque_app::ports::events::NoEvents;
use picturesque_app::ports::projects::ProjectStore;
use picturesque_app::projects::ProjectService;
use picturesque_core::projects::suggest_projects;
use picturesque_infra::catalog::SqliteCatalog;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let source = args.first().filter(|a| !a.starts_with("--"));
    let source = source.expect("usage: eval_projects <catalog.sqlite> [--repeat <n>]");
    let repeat = args.iter().position(|a| a == "--repeat");
    let repeat = repeat.and_then(|i| args.get(i + 1)?.parse::<u32>().ok());
    let work = tempfile::tempdir().unwrap();
    let copy = work.path().join("catalog.sqlite");
    copy_catalog(Path::new(source), &copy);
    // Opening brings the copy to the current schema.
    let catalog = Arc::new(SqliteCatalog::open(&copy).unwrap());
    if let Some(n) = repeat {
        fill(&copy, n);
    }

    let start = Instant::now();
    let photos = catalog.project_photos().unwrap();
    let read = start.elapsed();
    let start = Instant::now();
    let suggestions = suggest_projects(&photos);
    println!(
        "{} photos read in {read:.1?}, {} projects suggested in {:.1?}",
        photos.len(),
        suggestions.len(),
        start.elapsed()
    );
    let service = ProjectService::new(catalog.clone(), Arc::new(NoEvents));
    for run in ["first (stores the projects)", "unchanged"] {
        let start = Instant::now();
        service.refresh().unwrap();
        println!("refresh, {run}: {:.1?}", start.elapsed());
    }
    let start = Instant::now();
    let projects = service.projects(None).unwrap();
    println!("listed in {:.1?}", start.elapsed());
    for project in projects.iter().take(40) {
        let cover = project.cover_id.unwrap_or_default();
        let of =
            |s: &&picturesque_core::projects::Suggestion| s.photos.iter().any(|id| id.0 == cover);
        println!(
            "{} to {}  {}  {} photos in {} series, likeliness {:.2}{}",
            project.first_day.as_deref().unwrap_or("-"),
            project.last_day.as_deref().unwrap_or("-"),
            project.place.as_deref().unwrap_or("no place"),
            project.photos,
            project.series,
            suggestions.iter().find(of).map_or(0.0, |s| s.likeliness),
            if project.suggested { "" } else { "  (kept)" },
        );
    }
}

fn copy_catalog(from: &Path, to: &Path) {
    std::fs::copy(from, to).unwrap();
    let wal = |p: &Path| PathBuf::from(format!("{}-wal", p.display()));
    if wal(from).exists() {
        std::fs::copy(wal(from), wal(to)).unwrap();
    }
}

fn fill(path: &Path, times: u32) {
    let conn = rusqlite::Connection::open(path).unwrap();
    let count: i64 = conn
        .query_row("SELECT max(id) FROM photo", [], |r| r.get(0))
        .unwrap();
    for n in 1..=i64::from(times) {
        conn.execute(
            "INSERT INTO photo (id, captured_local, captured_offset_s, gps_lat, gps_lon,
                                place_city, place_country, place_country_code)
             SELECT id + ?1, strftime('%Y-%m-%dT%H:%M:%f', captured_local, ?2),
                    captured_offset_s, gps_lat, gps_lon,
                    place_city, place_country, place_country_code
             FROM photo WHERE id <= ?3",
            rusqlite::params![n * count, format!("-{} days", 10 * n), count],
        )
        .unwrap();
    }
}
