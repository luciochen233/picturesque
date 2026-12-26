//! Positions, and the places where a photographer usually takes photos.

use std::collections::{BTreeMap, BTreeSet};

use super::timeline::Outing;
use crate::metadata::GeoPoint;

/// Outings at least this far from every usual place are away.
pub(super) const AWAY_KM: f64 = 50.0;
/// Side of the cells days are counted in; a place is a cell and the cells
/// around it.
const CELL_KM: f64 = 5.0;
/// A usual place has photos of at least this many days.
const USUAL_DAYS: usize = 6;
/// The place with the most days is usual when they lie at least this many
/// days apart, first to last; it is home.
const HOME_SPAN: i32 = 14;
/// Any other place needs a longer time, or a long holiday would make its
/// place a usual one,
const USUAL_SPAN: i32 = 42;
/// and photos in at least one of this many weeks of that time, or the same
/// holiday every year would.
const USUAL_WEEKS: i32 = 6;

/// A position in kilometres from the centre of the Earth, where distances
/// need no care near the poles and the date line.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) struct Spot(pub [f64; 3]);

impl Spot {
    /// `None` for 0°, 0°, which cameras without a fix record.
    pub fn new(point: GeoPoint) -> Option<Self> {
        const EARTH_KM: f64 = 6371.0;
        let (lat, lon) = (point.latitude(), point.longitude());
        if lat == 0.0 && lon == 0.0 {
            return None;
        }
        let (lat, lon) = (lat.to_radians(), lon.to_radians());
        Some(Self([
            EARTH_KM * lat.cos() * lon.cos(),
            EARTH_KM * lat.cos() * lon.sin(),
            EARTH_KM * lat.sin(),
        ]))
    }

    /// Straight through the Earth: the distance along its surface, less
    /// 0.1% at 1,000 km.
    pub fn km(self, other: Self) -> f64 {
        let square = |i: usize| (self.0[i] - other.0[i]).powi(2);
        (square(0) + square(1) + square(2)).sqrt()
    }

    /// The middle of `spots`, which a few wrong positions do not move.
    pub fn middle(spots: &[Self]) -> Option<Self> {
        if spots.is_empty() {
            return None;
        }
        let axis = |i: usize| {
            let mut values: Vec<f64> = spots.iter().map(|s| s.0[i]).collect();
            let half = values.len() / 2;
            *values.select_nth_unstable_by(half, f64::total_cmp).1
        };
        Some(Self([axis(0), axis(1), axis(2)]))
    }

    fn cell(self) -> Cell {
        self.0.map(|v| (v / CELL_KM).floor() as i32)
    }
}

type Cell = [i32; 3];

/// Home and the other places the photographer keeps coming back to.
#[derive(Debug, Default)]
pub(super) struct UsualPlaces {
    places: Vec<Spot>,
}

/// The photos in one cell.
#[derive(Default)]
struct Stay {
    days: BTreeSet<i32>,
    sum: [f64; 3],
    count: usize,
}

impl UsualPlaces {
    /// Areas of about 10 km photographed on many separate days, over weeks.
    pub fn find(outings: &[Outing]) -> Self {
        let mut stays: BTreeMap<Cell, Stay> = BTreeMap::new();
        for shot in outings.iter().flat_map(|o| &o.shots) {
            if let Some(spot) = shot.spot {
                let stay = stays.entry(spot.cell()).or_default();
                stay.days.insert(shot.day);
                stay.count += 1;
                for (sum, v) in stay.sum.iter_mut().zip(spot.0) {
                    *sum += v;
                }
            }
        }
        // (days, cell) of every place with enough days, most days first.
        let mut candidates: Vec<(usize, Cell, BTreeSet<i32>)> = stays
            .keys()
            .map(|cell| {
                let days: BTreeSet<i32> = around(&stays, *cell)
                    .flat_map(|s| s.days.iter().copied())
                    .collect();
                (days.len(), *cell, days)
            })
            .filter(|(count, _, _)| *count >= USUAL_DAYS)
            .collect();
        candidates.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
        let mut usual = Self::default();
        for (i, (_, cell, days)) in candidates.iter().enumerate() {
            if !is_usual(days, i == 0) {
                continue;
            }
            let (mut sum, mut count) = ([0.0; 3], 0);
            for stay in around(&stays, *cell) {
                count += stay.count;
                for (sum, v) in sum.iter_mut().zip(stay.sum) {
                    *sum += v;
                }
            }
            let centre = Spot(sum.map(|v| v / count as f64));
            // The cells beside a place see the same photos.
            if usual.places.iter().all(|p| p.km(centre) > 2.0 * CELL_KM) {
                usual.places.push(centre);
            }
        }
        usual
    }

    /// Whether any usual place is known.
    pub fn known(&self) -> bool {
        !self.places.is_empty()
    }

    /// Kilometres to the nearest usual place.
    pub fn km(&self, spot: Spot) -> f64 {
        self.places
            .iter()
            .map(|p| p.km(spot))
            .fold(f64::INFINITY, f64::min)
    }

    /// Whether most of an outing was away from the usual places; `None`
    /// without locations.
    pub fn is_away(&self, outing: &Outing) -> Option<bool> {
        outing.spot?;
        let (mut away, mut near) = (0, 0);
        for spot in outing.shots.iter().filter_map(|s| s.spot) {
            if self.km(spot) > AWAY_KM {
                away += 1;
            } else {
                near += 1;
            }
        }
        Some(away > near)
    }
}

/// The photos in a cell and the cells touching it.
fn around(stays: &BTreeMap<Cell, Stay>, [x, y, z]: Cell) -> impl Iterator<Item = &Stay> {
    (-1..=1)
        .flat_map(move |dx| (-1..=1).map(move |dy| (dx, dy)))
        .flat_map(move |(dx, dy)| {
            stays
                .range([x + dx, y + dy, z - 1]..=[x + dx, y + dy, z + 1])
                .map(|(_, stay)| stay)
        })
}

fn is_usual(days: &BTreeSet<i32>, most: bool) -> bool {
    let (Some(first), Some(last)) = (days.first(), days.last()) else {
        return false;
    };
    let span = last - first + 1;
    if most {
        return span >= HOME_SPAN;
    }
    let weeks: BTreeSet<i32> = days.iter().map(|d| d.div_euclid(7)).collect();
    span >= USUAL_SPAN && weeks.len() as i32 * 7 * USUAL_WEEKS >= span
}
