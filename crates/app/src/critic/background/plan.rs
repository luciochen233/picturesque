//! The order the background critic works in, and what is left to do.

use std::collections::{HashMap, HashSet};

use picturesque_core::photo::PhotoId;

use super::super::CritiqueService;
use super::status::StyleProgress;
use crate::ports::catalog::{CatalogError, PhotoCatalog};
use crate::ports::critic::Throttle;
use crate::rules::RuleMatcher;
use crate::series::SeriesService;
use crate::settings::{CriticIntensity, CriticPreset, CriticSettings, CriticStyle};

/// Where a photo comes in the order (lower first).
fn tier(
    id: PhotoId,
    picks: &HashSet<PhotoId>,
    best: &HashSet<PhotoId>,
    in_series: &HashSet<PhotoId>,
) -> u8 {
    if best.contains(&id) || picks.contains(&id) {
        0
    } else if !in_series.contains(&id) {
        1
    } else {
        2
    }
}

/// The throttle for an intensity: gentle uses half the threads at low
/// priority.
pub fn throttle(intensity: CriticIntensity) -> Throttle {
    match intensity {
        CriticIntensity::Gentle => Throttle {
            low_priority: true,
            threads: Some(
                std::thread::available_parallelism()
                    .map_or(2, |n| n.get() as u32)
                    .div_ceil(2),
            ),
        },
        CriticIntensity::WhenIdle | CriticIntensity::Full => Throttle {
            low_priority: false,
            threads: None,
        },
    }
}

/// A critique to write: a photo in a style.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub(super) struct Pair {
    pub photo: PhotoId,
    pub style: CriticPreset,
}

/// A pair with its place in the order; the fields are compared in turn,
/// lower first. Inside a tier the critic goes style by style: the model
/// reads the instructions anew each time the style changes, which takes
/// seconds.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
struct Todo {
    stale: bool,
    tier: u8,
    /// Position among the styles that run.
    style: u8,
    /// Position among the photos, newest first.
    newest: u32,
    photo: PhotoId,
}

/// What there is to critique, per style that runs for the photos its rule
/// matches. Loaded anew for each step: flags, stars, series, projects and
/// settings change while the critic works.
#[derive(Debug)]
pub(super) struct Plan {
    todo: Vec<Todo>,
    /// The styles that run, the main one first.
    pub styles: Vec<StyleProgress>,
}

impl Plan {
    pub(super) fn load(
        catalog: &dyn PhotoCatalog,
        critiques: &CritiqueService,
        series: &SeriesService,
        settings: &CriticSettings,
    ) -> Result<Self, CatalogError> {
        let mut plan = Self {
            todo: Vec::new(),
            styles: Vec::new(),
        };
        let mut running: Vec<&CriticStyle> = settings.running().collect();
        if running.is_empty() {
            return Ok(plan);
        }
        // The other styles stay in the order of `CriticPreset::ALL`.
        running.sort_by_key(|s| s.style != settings.preset);

        let photos = photos_in_order(catalog, series)?;
        let mut rules = RuleMatcher::new(catalog);
        for (i, running) in running.into_iter().enumerate() {
            let style = running.style;
            let matching = rules.photos(&running.photos)?;
            let critiques = critiques.written(style, settings)?;
            let mut progress = StyleProgress {
                style,
                critiqued: 0,
                stale: 0,
                missing: 0,
                total: 0,
            };
            for (newest, (photo, tier)) in photos.iter().enumerate() {
                if matching.as_ref().is_some_and(|m| !m.contains(photo)) {
                    continue;
                }
                progress.total += 1;
                // Whether its critique is current, if it has one.
                let stale = match critiques.get(photo) {
                    Some(true) => {
                        progress.critiqued += 1;
                        continue;
                    }
                    Some(false) => {
                        progress.stale += 1;
                        true
                    }
                    None => {
                        progress.missing += 1;
                        false
                    }
                };
                plan.todo.push(Todo {
                    stale,
                    tier: *tier,
                    style: i as u8,
                    newest: newest as u32,
                    photo: *photo,
                });
            }
            plan.styles.push(progress);
        }
        Ok(plan)
    }

    fn pair(&self, todo: &Todo) -> Pair {
        Pair {
            photo: todo.photo,
            style: self.styles[usize::from(todo.style)].style,
        }
    }

    /// What to critique next, leaving out `failed`: first for the photos on
    /// screen (`on_screen`, the latest list first), then for the others.
    /// Forgets the photos on screen with nothing left to do.
    pub(super) fn next(
        &self,
        on_screen: &mut Vec<Vec<PhotoId>>,
        failed: &HashSet<Pair>,
    ) -> Option<Pair> {
        let places: HashMap<PhotoId, usize> = on_screen
            .iter()
            .enumerate()
            .flat_map(|(place, photos)| photos.iter().map(move |id| (*id, place)))
            .collect();
        let mut waiting = HashSet::new();
        let mut next: Option<(usize, &Todo)> = None;
        for todo in &self.todo {
            if !failed.is_empty() && failed.contains(&self.pair(todo)) {
                continue;
            }
            let place = places.get(&todo.photo).copied();
            if place.is_some() {
                waiting.insert(todo.photo);
            }
            let this = (place.unwrap_or(usize::MAX), todo);
            if next.is_none_or(|first| this < first) {
                next = Some(this);
            }
        }
        on_screen.retain_mut(|photos| {
            photos.retain(|id| waiting.contains(id));
            !photos.is_empty()
        });
        next.map(|(_, todo)| self.pair(todo))
    }

    /// How many of `pairs` still are to be critiqued.
    pub(super) fn count(&self, pairs: &HashSet<Pair>) -> usize {
        if pairs.is_empty() {
            return 0;
        }
        let todo = self.todo.iter().map(|t| self.pair(t));
        todo.filter(|pair| pairs.contains(pair)).count()
    }

    /// Records that `pair` was critiqued, to report it without loading the
    /// plan again.
    pub(super) fn done(&mut self, pair: Pair) {
        let Some(at) = self.todo.iter().position(|t| self.pair(t) == pair) else {
            return;
        };
        let todo = self.todo.swap_remove(at);
        let progress = &mut self.styles[usize::from(todo.style)];
        progress.critiqued += 1;
        if todo.stale {
            progress.stale -= 1;
        } else {
            progress.missing -= 1;
        }
    }
}

/// Every photo but rejects with its tier, newest first, undated last.
fn photos_in_order(
    catalog: &dyn PhotoCatalog,
    series: &SeriesService,
) -> Result<Vec<(PhotoId, u8)>, CatalogError> {
    let rejected: HashSet<PhotoId> = catalog.rejected_photos()?.into_iter().collect();
    let picks: HashSet<PhotoId> = catalog.picked_photos()?.into_iter().collect();
    // A leaf of one photo has no rivals: it ranks like a single photo.
    let series: Vec<_> = series
        .stored_series()
        .into_iter()
        .filter(|s| s.members.len() > 1)
        .collect();
    let best: HashSet<PhotoId> = series.iter().map(|s| s.best).collect();
    let in_series: HashSet<PhotoId> = series
        .iter()
        .flat_map(|s| s.members.iter().copied())
        .collect();
    let mut photos = catalog.capture_times()?;
    photos.retain(|(id, _)| !rejected.contains(id));
    photos.sort_unstable_by(|a, b| b.1.cmp(&a.1).then(b.0.cmp(&a.0)));
    Ok(photos
        .into_iter()
        .map(|(id, _)| (id, tier(id, &picks, &best, &in_series)))
        .collect())
}
