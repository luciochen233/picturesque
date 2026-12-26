//! The photos in the order they were really taken, cut into outings.

use std::collections::BTreeMap;

use chrono::{Datelike, NaiveDate};

use super::ProjectPhoto;
use super::places::Spot;
use crate::photo::PhotoId;

pub(super) const HOUR_MS: i64 = 3_600_000;
/// A longer pause ends an outing.
const PAUSE_MS: i64 = 3 * HOUR_MS;
/// A pause long enough to go somewhere else.
const BREAK_MS: i64 = HOUR_MS / 3;
/// After a break, this far from the place before is another outing.
const MOVED_KM: f64 = 25.0;
/// Photos closer together than this show the same moment.
const MOMENT_MS: i64 = 2_000;

/// A dated photo.
#[derive(Debug, Clone, Copy)]
pub(super) struct Shot {
    pub id: PhotoId,
    /// Milliseconds since 1970, in real time.
    pub at: i64,
    /// Days since the year 1.
    pub day: i32,
    pub spot: Option<Spot>,
}

/// Photos without a long pause between them, at one place.
#[derive(Debug, Clone)]
pub(super) struct Outing {
    /// Series after series, each in order.
    pub shots: Vec<Shot>,
    pub start: i64,
    /// The last photo; a series that goes on after a long pause (put
    /// together by hand) counts up to that pause.
    pub end: i64,
    /// The day of its first photo.
    pub day: i32,
    /// Where most of it was; `None` without locations.
    pub spot: Option<Spot>,
    /// How much was photographed: midway (geometric) between the photos and
    /// the separate moments they show, so one long burst is not a shoot.
    pub size: f64,
}

/// Whether two places are too far apart for one outing; not when one of
/// them is unknown.
pub(super) fn moved(a: Option<Spot>, b: Option<Spot>) -> bool {
    matches!((a, b), (Some(a), Some(b)) if a.km(b) > MOVED_KM)
}

/// A series, or a photo without one.
struct Unit {
    shots: Vec<Shot>,
    start: i64,
    end: i64,
}

/// The dated photos as outings, in time order.
pub(super) fn outings(photos: &[ProjectPhoto]) -> Vec<Outing> {
    let mut outings = Vec::new();
    let mut stops: Vec<Outing> = Vec::new();
    for unit in units(photos) {
        let pause = stops.last().map_or(0, |s| unit.start - s.end);
        if pause > PAUSE_MS {
            split_where_moved(std::mem::take(&mut stops), &mut outings);
        }
        match stops.last_mut() {
            Some(stop) if pause <= BREAK_MS => stop.add(unit),
            _ => stops.push(Outing {
                day: unit.shots[0].day,
                shots: unit.shots,
                start: unit.start,
                end: unit.end,
                spot: None,
                size: 0.0,
            }),
        }
    }
    split_where_moved(stops, &mut outings);
    outings
}

impl Outing {
    fn add(&mut self, unit: Unit) {
        self.shots.extend(unit.shots);
        self.end = self.end.max(unit.end);
    }

    fn locate(&mut self) {
        let spots: Vec<Spot> = self.shots.iter().filter_map(|s| s.spot).collect();
        self.spot = Spot::middle(&spots);
    }

    fn measure(&mut self) {
        let mut times: Vec<i64> = self.shots.iter().map(|s| s.at).collect();
        times.sort_unstable();
        let mut moments = 0;
        let mut last = None;
        for at in times {
            if last.is_none_or(|last| at - last >= MOMENT_MS) {
                moments += 1;
                last = Some(at);
            }
        }
        self.size = (self.shots.len() as f64 * f64::from(moments)).sqrt();
    }
}

/// Joins `stops`, with only short breaks between them, into outings: a new
/// one wherever the photographer went far, at the longest break on the way.
fn split_where_moved(mut stops: Vec<Outing>, outings: &mut Vec<Outing>) {
    stops.iter_mut().for_each(Outing::locate);
    let mut cuts = vec![false; stops.len()];
    let mut last: Option<usize> = None;
    for (i, stop) in stops.iter().enumerate() {
        if stop.spot.is_none() {
            continue;
        }
        if let Some(last) = last
            && moved(stops[last].spot, stop.spot)
            && let Some(cut) = (last + 1..=i).max_by_key(|k| stops[*k].start - stops[*k - 1].end)
        {
            cuts[cut] = true;
        }
        last = Some(i);
    }
    let first = outings.len();
    for (i, stop) in stops.into_iter().enumerate() {
        match outings.last_mut() {
            Some(outing) if i > 0 && !cuts[i] => {
                outing.shots.extend(stop.shots);
                outing.end = outing.end.max(stop.end);
            }
            _ => outings.push(stop),
        }
    }
    for outing in &mut outings[first..] {
        outing.locate();
        outing.measure();
    }
}

/// Every series and photo without one, by its start.
fn units(photos: &[ProjectPhoto]) -> Vec<Unit> {
    let mut members: BTreeMap<PhotoId, Vec<Shot>> = BTreeMap::new();
    for (at, photo) in real_times(photos) {
        let local = photo.taken.map(|t| t.local.date());
        let day = photo.day.or(local).unwrap_or(NaiveDate::MIN);
        members
            .entry(photo.series.unwrap_or(photo.id))
            .or_default()
            .push(Shot {
                id: photo.id,
                at,
                day: day.num_days_from_ce(),
                spot: photo.location.and_then(Spot::new),
            });
    }
    let mut units: Vec<Unit> = members
        .into_values()
        .map(|mut shots| {
            shots.sort_by_key(|s| (s.at, s.id));
            let first = shots.chunk_by(|a, b| b.at - a.at <= PAUSE_MS).next();
            let end = first.and_then(|run| run.last()).map_or(0, |s| s.at);
            Unit {
                start: shots[0].at,
                end,
                shots,
            }
        })
        .collect();
    units.sort_by_key(|u| (u.start, u.shots[0].id));
    units
}

/// When each dated photo was really taken. A photo that does not say its
/// UTC offset gets the one of the photo nearest in local time that does;
/// photos without a long pause between them get the same one.
fn real_times(photos: &[ProjectPhoto]) -> Vec<(i64, &ProjectPhoto)> {
    let mut known: Vec<(i64, i64)> = Vec::new();
    let mut unknown: Vec<(i64, &ProjectPhoto)> = Vec::new();
    let mut times = Vec::with_capacity(photos.len());
    for photo in photos {
        let Some(taken) = photo.taken else {
            continue;
        };
        let local = taken.local.and_utc().timestamp_millis();
        match taken.offset {
            Some(offset) => {
                let offset = i64::from(offset.local_minus_utc()) * 1000;
                known.push((local, offset));
                times.push((local - offset, photo));
            }
            None => unknown.push((local, photo)),
        }
    }
    known.sort_unstable();
    unknown.sort_by_key(|(local, photo)| (*local, photo.id));
    for run in unknown.chunk_by(|a, b| b.0 - a.0 <= PAUSE_MS) {
        let (first, last) = (run[0].0, run[run.len() - 1].0);
        let after = known.partition_point(|(local, _)| *local < first);
        let before = after.checked_sub(1).map(|i| known[i]);
        let offset = match (before, known.get(after)) {
            (Some(b), Some(a)) if first - b.0 < a.0 - last => b.1,
            (_, Some(a)) => a.1,
            (Some(b), None) => b.1,
            (None, None) => 0,
        };
        times.extend(run.iter().map(|(local, photo)| (local - offset, *photo)));
    }
    times
}
