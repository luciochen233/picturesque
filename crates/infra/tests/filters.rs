//! The filters by series, suggestions, people, shooting settings and
//! projects.

use std::path::PathBuf;

use picturesque_app::library::{Counted, NumberRange, PhotoQuery, SeriesFilter, SuggestedReject};
use picturesque_app::ports::catalog::{PhotoCatalog, PhotoScore, StoredSeries};
use picturesque_app::ports::projects::ProjectStore;
use picturesque_core::decision::{Decision, Flag, Rating};
use picturesque_core::hash::ContentHash;
use picturesque_core::media::MediaFormat;
use picturesque_core::metadata::{CaptureMetadata, Exposure, ExposureTime};
use picturesque_core::photo::{Asset, NewPhoto, PhotoAssets, PhotoId};
use picturesque_core::projects::Change;
use picturesque_core::ranking::{Ranked, RejectReason};
use picturesque_core::series::Subject;
use picturesque_infra::catalog::SqliteCatalog;

/// Photos 1, 2, … with these settings.
fn library(settings: &[Exposure]) -> SqliteCatalog {
    let c = SqliteCatalog::open_in_memory().unwrap();
    for (i, exposure) in settings.iter().enumerate() {
        let n = i as u8 + 1;
        let photo = NewPhoto {
            metadata: CaptureMetadata {
                exposure: *exposure,
                ..Default::default()
            },
            assets: PhotoAssets::new(vec![Asset {
                format: MediaFormat::Jpeg,
                path: PathBuf::from(format!("{n}.JPG")),
                size: 1,
                hash: ContentHash::from_bytes([n; 32]),
            }])
            .unwrap(),
        };
        assert_eq!(c.insert_photo(&photo).unwrap(), PhotoId(i64::from(n)));
    }
    c
}

/// A library of `count` photos that say nothing of their settings.
fn plain(count: usize) -> SqliteCatalog {
    library(&vec![Exposure::default(); count])
}

/// A series of one leaf; the first photo is its best.
fn series(members: &[i64]) -> StoredSeries {
    let members: Vec<_> = members.iter().copied().map(PhotoId).collect();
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

fn score(id: i64) -> PhotoScore {
    PhotoScore {
        id: PhotoId(id),
        score: 0.5,
        aesthetic: None,
        critique: None,
        eyes_closed: None,
        faces: 0,
        keeper: false,
        reject: None,
    }
}

fn flag(c: &SqliteCatalog, id: i64, flag: Flag) {
    let rating = Rating::new(0).unwrap();
    c.set_decision(PhotoId(id), Decision { flag, rating })
        .unwrap();
}

/// The photos matching `query`; the counts must agree.
fn ids(c: &SqliteCatalog, query: PhotoQuery) -> Vec<i64> {
    let page = c.query(&query).unwrap();
    let mut ids: Vec<i64> = page.photos.iter().map(|p| p.id).collect();
    ids.sort_unstable();
    assert_eq!(page.total, ids.len(), "{query:?}");
    assert_eq!(
        c.facets(Some(&query)).unwrap().total,
        ids.len(),
        "{query:?}"
    );
    ids
}

fn range(min: Option<f64>, max: Option<f64>) -> Option<NumberRange> {
    Some(NumberRange { min, max })
}

#[test]
fn series_that_are_left_to_decide_and_photos_in_none() {
    let c = plain(8);
    // 7 and 8 are in no series.
    c.replace_series(&[series(&[1, 2, 3]), series(&[4, 5, 6])])
        .unwrap();
    let by = |series| {
        let query = PhotoQuery {
            series: Some(series),
            ..Default::default()
        };
        ids(&c, query)
    };
    assert_eq!(by(SeriesFilter::InSeries), [1, 2, 3, 4, 5, 6]);
    assert_eq!(by(SeriesFilter::Single), [7, 8]);
    assert_eq!(by(SeriesFilter::Undecided), [1, 2, 3, 4, 5, 6]);
    assert_eq!(by(SeriesFilter::Decided), [] as [i64; 0]);

    // A series is decided with its last photo, not before.
    flag(&c, 1, Flag::Pick);
    flag(&c, 2, Flag::Reject);
    flag(&c, 7, Flag::Pick);
    assert_eq!(by(SeriesFilter::Undecided), [1, 2, 3, 4, 5, 6]);
    flag(&c, 3, Flag::Reject);
    assert_eq!(by(SeriesFilter::Undecided), [4, 5, 6]);
    assert_eq!(by(SeriesFilter::Decided), [1, 2, 3]);
    // An auto-picked photo is still undecided, and so is one unflagged again.
    c.replace_scores(&[PhotoScore {
        keeper: true,
        ..score(4)
    }])
    .unwrap();
    flag(&c, 5, Flag::Reject);
    flag(&c, 6, Flag::Reject);
    assert_eq!(by(SeriesFilter::Undecided), [4, 5, 6]);
    flag(&c, 3, Flag::Unflagged);
    assert_eq!(by(SeriesFilter::Decided), [] as [i64; 0]);

    // The whole series counts, whatever else is filtered.
    let query = PhotoQuery {
        series: Some(SeriesFilter::Undecided),
        flags: Some(vec![Flag::Pick]),
        ..Default::default()
    };
    assert_eq!(ids(&c, query), [1]);
    // Stacked, each series shows one photo.
    let query = PhotoQuery {
        series: Some(SeriesFilter::Undecided),
        collapse_series: Some(true),
        ..Default::default()
    };
    assert_eq!(ids(&c, query), [1, 4]);
}

#[test]
fn suggested_rejects_by_reason_like_the_flags() {
    let c = plain(6);
    c.replace_series(&[series(&[1, 2, 3, 4])]).unwrap();
    let suggested = |id, reason| PhotoScore {
        reject: Some(reason),
        ..score(id)
    };
    c.replace_scores(&[
        score(1),
        suggested(2, RejectReason::Duplicate),
        suggested(3, RejectReason::Duplicate),
        suggested(4, RejectReason::Blurred),
    ])
    .unwrap();
    let by = |reasons: &[SuggestedReject], flags: Option<Vec<Flag>>| {
        let query = PhotoQuery {
            suggested_rejects: Some(reasons.to_vec()),
            flags,
            ..Default::default()
        };
        ids(&c, query)
    };
    let counts = || c.facets(None).unwrap().suggested_rejects;
    let count = |value, count| Counted { value, count };
    use SuggestedReject::{Blurred, Duplicate};
    assert_eq!(by(&[Duplicate], None), [2, 3]);
    assert_eq!(by(&[Blurred], None), [4]);
    assert_eq!(by(&[Blurred, Duplicate], None), [2, 3, 4]);
    // None chosen: no filter.
    assert_eq!(by(&[], None), [1, 2, 3, 4, 5, 6]);
    assert_eq!(counts(), [count(Duplicate, 2), count(Blurred, 1)]);

    // Decided photos are no suggestions; chosen with a flag, either matches.
    flag(&c, 2, Flag::Pick);
    assert_eq!(by(&[Duplicate], None), [3]);
    assert_eq!(by(&[Duplicate], Some(vec![Flag::Pick])), [2, 3]);
    assert_eq!(counts(), [count(Blurred, 1), count(Duplicate, 1)]);

    // What the tiles say and what the filter finds is the same, also when
    // the best photo they were compared with is rejected.
    flag(&c, 1, Flag::Reject);
    assert_eq!(by(&[Blurred, Duplicate], None), [] as [i64; 0]);
    assert_eq!(counts(), []);
    let shown = c.query(&PhotoQuery::default()).unwrap().photos;
    assert!(shown.iter().all(|p| p.suggested_reject.is_none()));
}

#[test]
fn how_many_people_are_in_the_photo() {
    let c = plain(6);
    // Photo 6 was not analyzed.
    let faces = [0, 1, 2, 3, 8];
    let scores: Vec<_> = (1..)
        .zip(faces)
        .map(|(id, faces)| PhotoScore { faces, ..score(id) })
        .collect();
    c.replace_scores(&scores).unwrap();
    for (min, max, expected) in [
        (Some(1.0), Some(1.0), &[2][..]),
        (Some(2.0), Some(3.0), &[3, 4]),
        (Some(4.0), None, &[5]),
        (None, Some(0.0), &[1, 6]),
        (None, None, &[1, 2, 3, 4, 5, 6]),
    ] {
        let query = PhotoQuery {
            faces: range(min, max),
            ..Default::default()
        };
        assert_eq!(ids(&c, query), expected, "{min:?} to {max:?}");
    }
}

#[test]
fn shooting_settings_in_ranges_with_room_for_rounding() {
    let shot = |iso, f_number, (numerator, denominator), focal_length_mm| Exposure {
        iso: Some(iso),
        f_number: Some(f_number),
        exposure_time: Some(ExposureTime {
            numerator,
            denominator,
        }),
        focal_length_mm: Some(focal_length_mm),
    };
    let c = library(&[
        shot(100, 2.8, (1, 1000), 24.0),
        shot(400, 5.6, (10, 600), 50.0),
        // As some cameras write 1/60 s, f/5.6 and 70 mm.
        shot(800, 5.66, (1, 64), 69.6),
        shot(6400, 11.0, (2, 1), 200.0),
        // A lens without contacts, and no time.
        shot(0, 0.0, (0, 1), 0.0),
        // Says nothing.
        Exposure::default(),
    ]);
    let empty = PhotoQuery::default;
    for (query, expected) in [
        (
            PhotoQuery {
                iso: range(Some(400.0), None),
                ..empty()
            },
            &[2, 3, 4][..],
        ),
        (
            PhotoQuery {
                iso: range(Some(400.0), Some(800.0)),
                ..empty()
            },
            &[2, 3],
        ),
        (
            PhotoQuery {
                iso: range(None, Some(200.0)),
                ..empty()
            },
            &[1],
        ),
        // 1/60 s or slower, and or faster: both spellings are 1/60 s.
        (
            PhotoQuery {
                shutter: range(Some(1.0 / 60.0), None),
                ..empty()
            },
            &[2, 3, 4],
        ),
        (
            PhotoQuery {
                shutter: range(None, Some(1.0 / 60.0)),
                ..empty()
            },
            &[1, 2, 3],
        ),
        // The next speeds are others.
        (
            PhotoQuery {
                shutter: range(Some(1.0 / 125.0), Some(1.0 / 80.0)),
                ..empty()
            },
            &[],
        ),
        (
            PhotoQuery {
                aperture: range(Some(5.6), Some(5.6)),
                ..empty()
            },
            &[2, 3],
        ),
        (
            PhotoQuery {
                aperture: range(None, Some(4.0)),
                ..empty()
            },
            &[1],
        ),
        (
            PhotoQuery {
                focal_length: range(Some(70.0), None),
                ..empty()
            },
            &[3, 4],
        ),
        (
            PhotoQuery {
                focal_length: range(Some(24.0), Some(70.0)),
                ..empty()
            },
            &[1, 2, 3],
        ),
        // Together, all of them must match.
        (
            PhotoQuery {
                iso: range(Some(400.0), None),
                aperture: range(Some(8.0), None),
                ..empty()
            },
            &[4],
        ),
        // Open at both ends, it says nothing.
        (
            PhotoQuery {
                iso: range(None, None),
                ..empty()
            },
            &[1, 2, 3, 4, 5, 6],
        ),
    ] {
        assert_eq!(ids(&c, query.clone()), expected, "{query:?}");
    }
}

#[test]
fn photos_of_projects_and_of_none() {
    let c = plain(6);
    let photos = |ids: &[i64]| ids.iter().copied().map(PhotoId).collect::<Vec<_>>();
    let trip = c
        .create_project(Some("Trip"), &photos(&[1, 2, 3]), false, 0)
        .unwrap();
    let family = c
        .create_project(None, &photos(&[3, 4]), false, trip)
        .unwrap();
    let of = |projects: &[i64]| {
        let query = PhotoQuery {
            projects: Some(projects.to_vec()),
            ..Default::default()
        };
        ids(&c, query)
    };
    let of_none = || {
        let query = PhotoQuery {
            no_project: Some(true),
            ..Default::default()
        };
        ids(&c, query)
    };
    assert_eq!(of(&[trip]), [1, 2, 3]);
    // In every one of them, as all filters combine.
    assert_eq!(of(&[trip, family]), [3]);
    assert_eq!(of(&[]), [1, 2, 3, 4, 5, 6]);
    assert_eq!(of_none(), [5, 6]);

    // Suggested projects count too.
    let suggested = Change::Create(photos(&[5]));
    assert_eq!(c.apply_changes(&[suggested], family).unwrap().len(), 1);
    assert_eq!(of_none(), [6]);

    // Not what was taken out, nor a deleted project.
    c.remove_from_project(trip, &photos(&[1]), false).unwrap();
    assert_eq!(of(&[trip]), [2, 3]);
    assert_eq!(of_none(), [1, 6]);
    c.set_dismissed(family, true).unwrap();
    assert_eq!(of_none(), [1, 4, 6]);
    assert_eq!(of(&[family]), [] as [i64; 0]);
}

#[test]
fn a_stack_counts_the_photos_that_match() {
    let c = plain(7);
    // Best first: 1, 2, 3, 4; and 5, 6. 7 is in no series.
    c.replace_series(&[series(&[1, 2, 3, 4]), series(&[5, 6])])
        .unwrap();
    let sizes = |query: PhotoQuery| {
        let mut sizes: Vec<_> = c
            .query(&query)
            .unwrap()
            .photos
            .iter()
            .map(|p| (p.id, p.stack_size))
            .collect();
        sizes.sort_unstable();
        sizes
    };
    let stacked = || PhotoQuery {
        collapse_series: Some(true),
        ..Default::default()
    };
    assert_eq!(sizes(stacked()), [(1, 4), (5, 2), (7, 0)]);
    // Without stacks there is nothing to count.
    assert!(sizes(PhotoQuery::default()).iter().all(|s| s.1 == 0));

    // Filtered, another photo can stand for the stack, also while the
    // series is shown in full: there it is stacked again.
    for id in [2, 4, 6] {
        flag(&c, id, Flag::Pick);
    }
    let picks = |expanded: &[i64]| PhotoQuery {
        flags: Some(vec![Flag::Pick]),
        expanded_series: Some(expanded.to_vec()),
        ..stacked()
    };
    assert_eq!(sizes(picks(&[])), [(2, 2), (6, 1)]);
    assert_eq!(sizes(picks(&[1])), [(2, 2), (4, 0), (6, 1)]);

    // With filters that have parameters of their own, and page by page.
    let found = PhotoQuery {
        photo_ids: Some(vec![2, 3, 4, 7]),
        faces: range(None, Some(0.0)),
        ..stacked()
    };
    assert_eq!(sizes(found.clone()), [(2, 3), (7, 0)]);
    let first = c
        .query(&PhotoQuery {
            limit: Some(1),
            ..found.clone()
        })
        .unwrap();
    let second = PhotoQuery {
        limit: Some(1),
        cursor: first.next_cursor,
        ..found
    };
    let second = c.query(&second).unwrap();
    let of = |p: &picturesque_app::library::PhotoSummary| (p.id, p.stack_size);
    let mut both = [of(&first.photos[0]), of(&second.photos[0])];
    both.sort_unstable();
    assert_eq!(both, [(2, 3), (7, 0)]);
}
