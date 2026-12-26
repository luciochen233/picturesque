//! How likely outings are one project.
//!
//! Each likeliness is a sum of plain terms, most of them in doublings (twice
//! as many photos, twice as far away), turned into 0–1. The weights were set
//! by hand on made-up libraries and one real shoot (ADR-0025): they order
//! suggestions by certainty and are not measured probabilities.

use std::collections::BTreeMap;

use super::places::{AWAY_KM, UsualPlaces};
use super::timeline::{HOUR_MS, Outing, moved};

/// A shoot or an event has at least this size ([`Outing::size`]),
const SHOOT_SIZE: f64 = 15.0;
/// and this many times that of an ordinary day.
const STANDS_OUT: f64 = 4.0;
/// Days before and after an outing that show what is ordinary: not the same
/// day of the next week, so that a weekly shoot stays something special.
const AROUND_DAYS: i32 = 6;
/// An ordinary day is as big as the third busiest of them.
const BUSY_DAYS: usize = 3;
/// How far from its middle an outing is still at one place.
const PLACE_KM: f64 = 10.0;
/// Longer than this away from home is living elsewhere.
const LONGEST_TRIP_DAYS: i32 = 180;
/// The same while no usual place is known.
const LONGEST_TOUR_DAYS: i32 = 45;

/// The size of an ordinary day around outing `i`, at its place: that of the
/// third busiest day of the six before and the six after it.
pub(super) fn ordinary(outings: &[Outing], i: usize) -> f64 {
    let outing = &outings[i];
    let mut days: BTreeMap<i32, f64> = BTreeMap::new();
    // Days may step back by one where time zones change.
    let close = |o: &&Outing| (o.day - outing.day).abs() <= AROUND_DAYS + 2;
    let before = outings[..i].iter().rev().take_while(close);
    let after = outings[i + 1..].iter().take_while(close);
    for other in before.chain(after) {
        let days_apart = (other.day - outing.day).abs();
        if (1..=AROUND_DAYS).contains(&days_apart) && !moved(outing.spot, other.spot) {
            *days.entry(other.day).or_default() += other.size;
        }
    }
    let mut sizes: Vec<f64> = days.into_values().collect();
    sizes.sort_unstable_by(|a, b| b.total_cmp(a));
    sizes.get(BUSY_DAYS - 1).copied().unwrap_or(0.0)
}

/// Whether outing `i` is big, and far bigger than an ordinary day.
pub(super) fn stands_out(outings: &[Outing], i: usize) -> bool {
    let size = outings[i].size;
    size >= SHOOT_SIZE && size >= STANDS_OUT * ordinary(outings, i)
}

/// How likely the outings of one day at one place are a shoot or an event:
/// from their size, how many times that of an ordinary day it is, how
/// densely they were taken, and whether they were taken at one place.
pub(super) fn shoot(parts: &[&Outing], ordinary: f64) -> f32 {
    let size: f64 = parts.iter().map(|o| o.size).sum();
    let taking: i64 = parts.iter().map(|o| o.end - o.start).sum();
    let hours = (taking as f64 / HOUR_MS as f64).max(0.5);
    let big = doublings(size, 30.0).clamp(-3.0, 3.0);
    let unusual = doublings(size, 8.0 * ordinary.max(1.0)).clamp(-3.0, 2.0);
    let dense = doublings(size / hours, 12.0).clamp(-2.0, 1.0);
    likeliness(big + 0.8 * unusual + 0.6 * dense + at_one_place(parts) - 0.5)
}

/// 0.5 when every photo with a location was taken at one place, -0.5 when
/// none was, 0 without locations.
fn at_one_place(parts: &[&Outing]) -> f64 {
    let (mut near, mut located) = (0, 0);
    for outing in parts {
        if let Some(middle) = outing.spot {
            for spot in outing.shots.iter().filter_map(|s| s.spot) {
                located += 1;
                near += usize::from(spot.km(middle) <= PLACE_KM);
            }
        }
    }
    if located == 0 {
        return 0.0;
    }
    near as f64 / located as f64 - 0.5
}

/// How likely outings away from the usual places are a trip: from their
/// number of photos, their days and the distance.
pub(super) fn trip(parts: &[&Outing], usual: &UsualPlaces) -> f32 {
    let mut days: BTreeMap<i32, usize> = BTreeMap::new();
    for shot in parts.iter().flat_map(|o| &o.shots) {
        *days.entry(shot.day).or_default() += 1;
    }
    let (Some((first, on_first)), Some((last, on_last))) =
        (days.first_key_value(), days.last_key_value())
    else {
        return 0.0;
    };
    let count: usize = days.values().sum();
    let spots = || parts.iter().filter_map(|o| o.spot);
    let far = if usual.known() {
        if last - first >= LONGEST_TRIP_DAYS {
            return 0.0;
        }
        spots().map(|s| usual.km(s)).fold(0.0, f64::max)
    } else {
        // Nobody knows where home is, so these may be everyday photos: only
        // many photos every day, on a way that leads somewhere, are a trip.
        let way = |a| spots().map(|b| b.km(a)).fold(0.0, f64::max);
        let far = spots().next().map_or(0.0, way);
        let tour = days.len() >= 3
            && last - first < LONGEST_TOUR_DAYS
            && count >= 20 * days.len()
            && (*on_first).min(*on_last) >= 10
            && far > AWAY_KM;
        if !tour {
            return 0.0;
        }
        far
    };
    let size = doublings(count as f64, 20.0).clamp(-2.0, 3.0);
    let long = doublings(days.len() as f64, 1.0).min(3.0);
    let distance = doublings(far, 100.0).clamp(-1.0, 2.0);
    likeliness(size + long + 0.5 * distance)
}

/// How many times `value` is twice as much as `usual`.
fn doublings(value: f64, usual: f64) -> f64 {
    (value / usual).log2()
}

/// Log-odds as 0–1.
fn likeliness(odds: f64) -> f32 {
    (1.0 / (1.0 + (-odds).exp())) as f32
}
