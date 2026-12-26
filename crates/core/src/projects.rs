//! Projects: photos that belong together beyond one series, guessed from
//! when and where they were taken (ADR-0025).
//!
//! The photos are cut into outings: runs without a long pause, at one
//! place. Outings far from everywhere the photographer usually takes
//! photos, day after day, are a trip. One outing with many photos, far more
//! than on an ordinary day there, is a shoot or an event. Everything else
//! is everyday life and is in no project: a wrong project is worse than a
//! missing one.

use chrono::NaiveDate;

use crate::metadata::{CaptureTime, GeoPoint};
use crate::photo::PhotoId;

mod places;
mod refresh;
mod score;
mod timeline;

pub use refresh::{Change, Membership, StoredProject, refresh_projects};

use places::UsualPlaces;
use timeline::{Outing, outings};

/// A group of photos is suggested from this likeliness on.
pub const SUGGEST_FROM: f32 = 0.75;
/// The longest pause inside a trip.
const TRIP_PAUSE_MS: i64 = 60 * timeline::HOUR_MS;

/// What suggesting projects knows about a photo.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ProjectPhoto {
    pub id: PhotoId,
    /// `None`: undated, and in no suggestion.
    pub taken: Option<CaptureTime>,
    pub location: Option<GeoPoint>,
    /// The series it is in; a series is never divided.
    pub series: Option<PhotoId>,
    /// The day it is shown under; its local date while that is not known.
    pub day: Option<NaiveDate>,
    /// When it came into the library, on the scale of
    /// [`StoredProject::created`].
    pub imported: i64,
}

/// Photos that are likely one project, in the order they were taken.
#[derive(Debug, Clone, PartialEq)]
pub struct Suggestion {
    pub photos: Vec<PhotoId>,
    /// How likely they belong together, 0–1; at least [`SUGGEST_FROM`].
    pub likeliness: f32,
}

/// The projects `photos` suggest, oldest first; no photo is in two of
/// them. The result does not depend on the order of `photos`.
pub fn suggest_projects(photos: &[ProjectPhoto]) -> Vec<Suggestion> {
    let outings = outings(photos);
    let usual = UsualPlaces::find(&outings);
    // (first outing, suggestion)
    let mut found: Vec<(usize, Suggestion)> = Vec::new();
    let mut taken = vec![false; outings.len()];
    for run in away(&outings, &usual) {
        let trip: Vec<&Outing> = run.iter().map(|i| &outings[*i]).collect();
        if let Some(suggestion) = suggestion(&trip, score::trip(&trip, &usual)) {
            for i in &run {
                taken[*i] = true;
            }
            found.push((run[0], suggestion));
        }
    }
    let standing_out = (0..outings.len())
        .filter(|i| !taken[*i] && score::stands_out(&outings, *i))
        .collect::<Vec<_>>();
    for event in standing_out.chunk_by(|a, b| same_event(&outings[*a], &outings[*b])) {
        let parts: Vec<&Outing> = event.iter().map(|i| &outings[*i]).collect();
        let ordinary = score::ordinary(&outings, event[0]);
        if let Some(suggestion) = suggestion(&parts, score::shoot(&parts, ordinary)) {
            found.push((event[0], suggestion));
        }
    }
    found.sort_by_key(|(first, _)| *first);
    found.into_iter().map(|(_, s)| s).collect()
}

/// The photos of `outings`, when they are likely enough one project.
fn suggestion(outings: &[&Outing], likeliness: f32) -> Option<Suggestion> {
    if likeliness < SUGGEST_FROM {
        return None;
    }
    let mut shots: Vec<_> = outings.iter().flat_map(|o| &o.shots).collect();
    shots.sort_by_key(|s| (s.at, s.id));
    Some(Suggestion {
        photos: shots.iter().map(|s| s.id).collect(),
        likeliness,
    })
}

/// Runs of consecutive outings (by index) away from every usual place, no
/// more than [`TRIP_PAUSE_MS`] apart. Outings without a location belong to
/// a run they lie in, but never begin or end one.
fn away(outings: &[Outing], usual: &UsualPlaces) -> Vec<Vec<usize>> {
    let mut runs: Vec<Vec<usize>> = Vec::new();
    // The outings without a location after the last run, and when they (or
    // it) ended; `None` when the last run is over.
    let mut open: Option<(Vec<usize>, i64)> = None;
    for (i, outing) in outings.iter().enumerate() {
        if open
            .as_ref()
            .is_some_and(|(_, end)| outing.start - end > TRIP_PAUSE_MS)
        {
            open = None;
        }
        match usual.is_away(outing) {
            Some(true) => {
                match (open.take(), runs.last_mut()) {
                    (Some((between, _)), Some(run)) => {
                        run.extend(between);
                        run.push(i);
                    }
                    _ => runs.push(vec![i]),
                }
                open = Some((Vec::new(), outing.end));
            }
            Some(false) => open = None,
            None => {
                if let Some((between, end)) = &mut open {
                    between.push(i);
                    *end = outing.end.max(*end);
                }
            }
        }
    }
    runs
}

/// Whether two outings that stand out are parts of one event: on the same
/// day and not at different places, as a wedding and its party in the
/// evening.
fn same_event(a: &Outing, b: &Outing) -> bool {
    a.day == b.day && !timeline::moved(a.spot, b.spot)
}

#[cfg(test)]
mod made_up;
#[cfg(test)]
mod tests;
