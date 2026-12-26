//! The projects suggested from made-up libraries.

use std::time::Instant;

use super::made_up::{HOME, Library, at, north};
use super::suggest_projects;
use crate::metadata::GeoPoint;
use crate::photo::PhotoId;

const NONE: Vec<Vec<i64>> = Vec::new();

#[test]
fn an_empty_library_has_no_projects() {
    assert_eq!(Library::default().suggested(), NONE);
}

#[test]
fn one_shoot_and_nothing_else_is_one_project() {
    let mut library = Library::default();
    let shoot = library.shoot(147, at(0, 13.6), 5.0, north(HOME));
    assert_eq!(library.suggested(), [shoot]);
    let likeliness = suggest_projects(&library.photos)[0].likeliness;
    assert!((0.95..=1.0).contains(&likeliness), "{likeliness}");
}

#[test]
fn a_shoot_of_bursts_is_a_project_and_one_burst_is_not() {
    let mut library = Library::default();
    // 24 bursts of six within five minutes, as a real shoot was.
    let shoot: Vec<i64> = (0..24)
        .flat_map(|i| {
            let start = at(0, 13.6 + f64::from(i) * 12.0 / 3600.0);
            library.shoot(6, start, 1.0 / 60.0, north(HOME))
        })
        .collect();
    // The dog jumping, 60 photos in three seconds.
    library.shoot(60, at(30, 13.6), 0.05, north(HOME));
    assert_eq!(library.suggested(), [shoot]);
}

#[test]
fn everyday_snapshots_are_no_project() {
    let mut library = Library::default();
    library.snapshots(0..120);
    assert_eq!(library.suggested(), NONE);
}

#[test]
fn a_trip_is_one_project_with_exactly_its_photos() {
    for per_day in [4, 40] {
        let mut library = Library::default();
        library.snapshots(0..20);
        let mut trip = Vec::new();
        for day in 20..25 {
            let place = north(200.0 + 15.0 * (day - 20) as f64);
            trip.extend(library.shoot(per_day, at(day, 10.0), 300.0, place));
        }
        library.snapshots(25..45);
        assert_eq!(library.suggested(), [trip], "{per_day} photos a day");
    }
}

#[test]
fn photos_without_a_location_during_a_trip_belong_to_it() {
    let mut library = Library::default();
    library.snapshots(0..20);
    let mut trip = library.shoot(30, at(20, 10.0), 60.0, north(300.0));
    trip.extend(library.shoot(25, at(21, 10.0), 60.0, None));
    trip.extend(library.shoot(30, at(22, 10.0), 60.0, north(320.0)));
    library.snapshots(23..45);
    assert_eq!(library.suggested(), [trip]);
}

#[test]
fn two_trips_with_days_at_home_between_are_two_projects() {
    let mut library = Library::default();
    library.snapshots(0..20);
    let first = library.shoot(60, at(20, 10.0), 400.0, north(200.0));
    library.snapshots(21..23);
    let second = library.shoot(60, at(23, 10.0), 400.0, north(-300.0));
    library.snapshots(24..40);
    assert_eq!(library.suggested(), [first, second]);
}

#[test]
fn a_month_at_one_far_place_is_a_trip_and_a_second_home_is_not() {
    let mut library = Library::default();
    let mut trip = Vec::new();
    for day in 0..200 {
        if (100..121).contains(&day) {
            trip.extend(library.shoot(12, at(day, 11.0), 240.0, north(900.0)));
        } else if day % 14 >= 12 {
            // Every other weekend at the cabin.
            library.shoot(6, at(day, 11.0), 100.0, north(120.0));
        } else {
            library.snapshots(day..day + 1);
        }
    }
    assert_eq!(library.suggested(), [trip]);
}

#[test]
fn a_few_photos_on_one_day_away_are_no_trip() {
    let mut library = Library::default();
    library.snapshots(0..20);
    library.shoot(5, at(20, 10.0), 200.0, north(80.0));
    library.snapshots(21..40);
    assert_eq!(library.suggested(), NONE);
}

#[test]
fn two_shoots_on_one_day_far_apart_are_two_projects() {
    let mut library = Library::default();
    library.snapshots(0..20);
    let morning = library.shoot(150, at(20, 10.0), 50.0, north(0.0));
    // An hour's drive later: less than the pause that ends an outing.
    let noon = library.shoot(200, at(20, 12.0), 60.0, north(40.0));
    library.snapshots(21..40);
    assert_eq!(library.suggested(), [morning, noon]);
}

#[test]
fn an_event_with_a_long_break_is_one_project() {
    let mut library = Library::default();
    let mut wedding = library.shoot(200, at(3, 13.0), 90.0, north(5.0));
    wedding.extend(library.shoot(300, at(3, 18.5), 300.0, north(9.0)));
    assert_eq!(library.suggested(), [wedding]);
}

#[test]
fn a_party_past_midnight_is_one_project() {
    let mut library = Library::default();
    library.snapshots(0..20);
    let party = library.shoot(90, at(20, 23.0), 240.0, north(3.0));
    library.snapshots(21..40);
    assert_eq!(library.suggested(), [party]);
}

#[test]
fn photos_are_ordered_by_real_time_across_a_flight() {
    // Tokyo until 17:00 on the 28th; home at 10:00 on the same date, which
    // is ten hours later.
    let mut library = Library::default();
    library.snapshots(0..20);
    let mut trip = Vec::new();
    let tokyo = GeoPoint::new(35.68, 139.76);
    for day in 21..28 {
        trip.extend(library.shoot_in(20, at(day, 9.0), 480.0, tokyo, Some(9)));
    }
    trip.extend(library.shoot_in(20, at(28, 14.0), 180.0, tokyo, Some(9)));
    library.shoot(4, at(28, 10.0), 30.0, north(HOME));
    library.snapshots(29..50);
    assert_eq!(library.suggested(), [trip]);

    // Inside one outing: an hour before landing by the clock, but later.
    let mut library = Library::default();
    let mut both = library.shoot_in(60, at(0, 17.0), 30.0, None, Some(9));
    both.extend(library.shoot_in(60, at(0, 1.0), 30.0, None, Some(-8)));
    assert_eq!(library.suggested(), [both]);
}

#[test]
fn a_camera_without_an_offset_follows_the_nearest_phone_photo() {
    let mut library = Library::default();
    let tokyo = GeoPoint::new(35.68, 139.76);
    let phone = library.shoot_in(10, at(9, 10.0), 60.0, tokyo, Some(9));
    let camera = library.shoot_in(100, at(9, 10.0), 60.0, None, None);
    library.shoot(3, at(0, 12.0), 5.0, north(HOME));
    let mut expected = [phone, camera].concat();
    let mut found = library.suggested().remove(0);
    found.sort_unstable();
    expected.sort_unstable();
    assert_eq!(found, expected);
}

#[test]
fn undated_photos_are_in_no_project() {
    let mut library = Library::default();
    let shoot = library.shoot(100, at(0, 13.0), 20.0, north(HOME));
    let first = library.photos.len();
    library.shoot(50, at(0, 13.0), 20.0, north(HOME));
    for photo in &mut library.photos[first..] {
        photo.taken = None;
        // Even in a series with dated photos.
        photo.series = Some(PhotoId(1));
    }
    assert_eq!(library.suggested(), [shoot]);
}

#[test]
fn without_locations_only_a_big_shoot_is_a_project() {
    let mut library = Library::default();
    let big = library.shoot(80, at(0, 13.0), 40.0, None);
    library.shoot(12, at(30, 13.0), 20.0, None);
    assert_eq!(library.suggested(), [big]);
}

#[test]
fn a_daily_studio_has_no_project_per_day() {
    for days in [5, 60] {
        let mut library = Library::default();
        for day in 0..days {
            library.shoot(
                80 + (day * 13 % 40) as usize,
                at(day, 9.0),
                120.0,
                north(0.0),
            );
        }
        assert_eq!(library.suggested(), NONE, "{days} days");
    }
}

#[test]
fn a_shoot_every_weekend_is_a_project_each_time() {
    let mut library = Library::default();
    let mut shoots = Vec::new();
    for week in 0..12 {
        for day in [week * 7 + 5, week * 7 + 6] {
            shoots.push(library.shoot(250, at(day, 14.0), 180.0, north((day % 4) as f64)));
        }
    }
    assert_eq!(library.suggested(), shoots);
}

#[test]
fn a_far_bigger_day_stands_out_from_a_busy_routine() {
    let mut library = Library::default();
    let mut big = Vec::new();
    for day in 0..40 {
        if day == 20 {
            big = library.shoot(700, at(day, 9.0), 400.0, north(0.0));
        } else {
            library.shoot(60, at(day, 9.0), 120.0, north(0.0));
        }
    }
    assert_eq!(library.suggested(), [big]);
}

#[test]
fn a_first_import_of_only_a_tour_is_one_project() {
    let mut library = Library::default();
    let mut tour = Vec::new();
    for day in 0..6 {
        let place = north(500.0 + 70.0 * day as f64);
        tour.extend(library.shoot(60, at(day, 10.0), 400.0, place));
    }
    assert_eq!(library.suggested(), [tour]);

    // With a few days at home on either side nobody can tell what is home,
    // so nothing is suggested rather than everything together.
    let mut library = Library::default();
    library.snapshots(0..3);
    for day in 3..9 {
        let place = north(500.0 + 70.0 * day as f64);
        library.shoot(60, at(day, 10.0), 400.0, place);
    }
    library.snapshots(9..12);
    assert!(library.suggested().iter().all(|s| s.len() <= 60));
}

#[test]
fn a_series_is_never_divided() {
    let mut library = Library::default();
    library.snapshots(0..20);
    let mut shoot = library.shoot(100, at(20, 10.0), 30.0, north(0.0));
    // The user put a photo of the evening into a series of the shoot.
    let late = library.shoot(1, at(20, 20.0), 0.0, north(0.0));
    library.series(&[shoot[99], late[0]]);
    // Between them, photos that have nothing to do with it.
    library.shoot(3, at(20, 15.0), 10.0, north(0.0));
    library.snapshots(21..40);
    shoot.extend(late);
    assert_eq!(library.suggested(), [shoot]);
}

#[test]
fn a_position_of_zero_is_not_a_place() {
    let mut library = Library::default();
    library.snapshots(0..20);
    let shoot = library.shoot(100, at(20, 10.0), 30.0, GeoPoint::new(0.0, 0.0));
    library.shoot(3, at(22, 10.0), 30.0, GeoPoint::new(0.0, 0.0));
    library.snapshots(23..40);
    assert_eq!(library.suggested(), [shoot]);
}

#[test]
fn places_beside_the_date_line_are_near_each_other() {
    let mut library = Library::default();
    for day in 0..20 {
        library.shoot(3, at(day, 12.0), 60.0, GeoPoint::new(-16.8, 179.99));
    }
    // Two kilometres east, on the other side of the line.
    library.shoot(8, at(20, 12.0), 60.0, GeoPoint::new(-16.8, -179.99));
    library.shoot(8, at(21, 12.0), 60.0, GeoPoint::new(-16.8, -179.99));
    assert_eq!(library.suggested(), NONE);
}

/// A year with home, work, a weekly studio, an event and two trips.
fn year() -> (Library, Vec<Vec<i64>>) {
    let mut library = Library::default();
    let mut expected: Vec<Vec<i64>> = vec![Vec::new(), Vec::new(), Vec::new()];
    for day in 0..365 {
        match day {
            100..=106 => {
                let place = north(700.0 + 30.0 * (day - 100) as f64);
                expected[0].extend(library.shoot(35, at(day, 9.0), 500.0, place));
            }
            180 => {
                library.snapshots(day..day + 1);
                expected[1] = library.shoot(320, at(day, 19.5), 330.0, north(12.0));
            }
            300..=302 => {
                expected[2].extend(library.shoot(9, at(day, 11.0), 300.0, north(-160.0)));
            }
            _ => library.snapshots(day..day + 1),
        }
    }
    (library, expected)
}

#[test]
fn a_year_of_photos_gives_its_event_and_its_trips() {
    let (library, expected) = year();
    assert_eq!(library.suggested(), expected);
}

#[test]
fn the_order_of_the_photos_does_not_matter() {
    let (library, expected) = year();
    let mut shuffled = Library {
        photos: library.photos.clone(),
    };
    // A fixed shuffle.
    let count = shuffled.photos.len();
    for i in (1..count).rev() {
        shuffled.photos.swap(i, (i * 7919 + 13) % (i + 1));
    }
    assert_eq!(shuffled.suggested(), expected);
    let likely = |l: &Library| -> Vec<f32> {
        suggest_projects(&l.photos)
            .iter()
            .map(|s| s.likeliness)
            .collect()
    };
    assert_eq!(likely(&shuffled), likely(&library));
}

#[test]
fn a_big_library_is_fast() {
    let mut library = Library::default();
    let mut day = 0;
    while library.photos.len() < 50_000 {
        let place = north((day * 37 % 90) as f64 * if day % 50 < 5 { 9.0 } else { 0.3 });
        let count = if day % 6 == 0 { 150 } else { 12 };
        library.shoot(count, at(day, 10.0), 200.0, place);
        day += 1;
    }
    let start = Instant::now();
    let found = suggest_projects(&library.photos);
    let took = start.elapsed();
    println!("{} projects in {took:.1?}", found.len());
    assert!(!found.is_empty());
    // Unoptimized builds are some ten times slower.
    let limit = if cfg!(debug_assertions) { 5_000 } else { 500 };
    assert!(took.as_millis() < limit, "{took:?}");
}
