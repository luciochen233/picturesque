//! The background critic (`docs/features/ai.rst`): critiques the photos of
//! the library, slowly, one at a time, so critiques count in the aesthetic
//! score everywhere.
//!
//! Off by default (`critic.background`). Each style that runs
//! (`critic.styles`) covers the photos its rule matches, rejects never. The
//! critic works through the pairs of photo and style without a current
//! critique: photos on screen first, in all their styles, then the best of
//! each series and picks, photos in no series, and the rest of each series;
//! within each style by style, the main one first, and newest first.
//! Critiques by another model or rubric stay until they are redone, after
//! every missing one. A critique whose photo the rule no longer matches
//! stays too, but is neither redone nor counted. Everything it needs is in
//! the catalog, so it resumes where it was after a restart.
//!
//! How hard it works is a setting (`critic.intensity`): *gentle* runs the
//! model at low priority on half the processor and waits while photos are
//! imported or analyzed, and on battery power; *full* does neither. By
//! default it also waits until nobody uses the computer (`crate::background`),
//! at either intensity. A critique the user asks for interrupts it
//! (`CritiqueService::critique`).

use std::collections::{HashSet, VecDeque};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

use picturesque_core::photo::PhotoId;

use super::{CritiqueError, CritiqueService};
use crate::analysis::AnalysisService;
use crate::background::{IdleGate, LOOK_AGAIN, PauseReason, WaitingWork};
use crate::pipeline::ImportPipeline;
use crate::ports::catalog::{CatalogError, PhotoCatalog};
use crate::ports::critic::CriticError;
use crate::ports::events::EventSink;
use crate::ports::settings::SettingsStore;
use crate::series::SeriesService;
use crate::settings::{CriticIntensity, CriticPreset, CriticSettings, Settings};

mod plan;
mod status;
pub use plan::throttle;
use plan::{Pair, Plan};
pub use status::{BackgroundCritiqueStatus, StyleProgress};

/// Critiques the time estimate averages over.
const RECENT: usize = 20;
/// How long it waits after a critique failed.
const AFTER_FAILURE: Duration = Duration::from_secs(2);
/// How long it waits after giving way to the user's critique.
const YIELD_FOR: Duration = Duration::from_secs(2);
/// Failures in a row after which it pauses.
const MAX_FAILURES: u32 = 3;

/// What one step of the worker did.
#[derive(Debug, Clone, PartialEq)]
pub enum Step {
    /// Turned off.
    Off,
    /// Cannot work now, and why.
    Paused(PauseReason),
    /// Every photo has a current critique in the styles that run for it.
    Finished,
    Critiqued(PhotoId, CriticPreset),
    /// Gave way to a critique the user asked for; tried again later.
    Yielded(PhotoId, CriticPreset),
    /// The critique failed; it is skipped until settings change.
    Failed(PhotoId, CriticPreset, String),
}

/// What the background critic needs from the rest of the app.
pub struct BackgroundDeps {
    pub critiques: Arc<CritiqueService>,
    pub catalog: Arc<dyn PhotoCatalog>,
    pub settings: Arc<dyn SettingsStore>,
    pub series: Arc<SeriesService>,
    pub analysis: Arc<AnalysisService>,
    pub pipeline: Arc<ImportPipeline>,
    pub idle: Arc<IdleGate>,
    pub events: Arc<dyn EventSink>,
}

impl std::fmt::Debug for BackgroundDeps {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("BackgroundDeps").finish_non_exhaustive()
    }
}

#[derive(Default)]
struct State {
    /// Photos the UI showed, a list per report, the latest first.
    on_screen: Vec<Vec<PhotoId>>,
    /// Critiques that failed, with the settings they failed with.
    failed: HashSet<Pair>,
    failed_with: Option<CriticSettings>,
    /// Critiques that failed one after the other.
    failures: u32,
    /// Seconds of recent critiques, newest last.
    recent: VecDeque<f32>,
    running: bool,
    paused: Option<PauseReason>,
    /// The user does not want to wait for an idle computer, until every
    /// critique is written.
    run_now: bool,
    /// It critiques one photo after another, so the processor is busy with
    /// that.
    started: bool,
    /// The counts last sent to the UI.
    reported: Vec<StyleProgress>,
    wake: bool,
    stopped: bool,
}

/// Most photos remembered as on screen.
const PRIORITY_LIMIT: usize = 200;

pub struct BackgroundCritic {
    deps: BackgroundDeps,
    state: Mutex<State>,
    signal: Condvar,
    started: AtomicBool,
}

impl std::fmt::Debug for BackgroundCritic {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("BackgroundCritic").finish_non_exhaustive()
    }
}

impl BackgroundCritic {
    pub fn new(deps: BackgroundDeps) -> Self {
        Self {
            deps,
            state: Mutex::new(State::default()),
            signal: Condvar::new(),
            started: AtomicBool::new(false),
        }
    }

    /// Critiques these photos (on screen) first, in every style that runs
    /// for them; those of earlier calls come next.
    pub fn prioritize(&self, ids: &[PhotoId]) {
        let mut state = self.state.lock().expect("background lock");
        for earlier in &mut state.on_screen {
            earlier.retain(|id| !ids.contains(id));
        }
        state.on_screen.insert(0, ids.to_vec());
        let mut room = PRIORITY_LIMIT;
        state.on_screen.retain_mut(|photos| {
            photos.truncate(room);
            room -= photos.len();
            !photos.is_empty()
        });
        drop(state);
        self.wake();
    }

    /// Looks for work again now (settings, decisions or models changed).
    pub fn wake(&self) {
        self.state.lock().expect("background lock").wake = true;
        self.signal.notify_all();
    }

    /// Writes what is left without waiting for an idle computer or mains
    /// power, or waits again.
    pub fn run_now(&self, now: bool) {
        self.state.lock().expect("background lock").run_now = now;
        self.wake();
        self.report();
    }

    pub fn stop(&self) {
        self.state.lock().expect("background lock").stopped = true;
        self.signal.notify_all();
        self.deps.idle.keep_awake(WaitingWork::Critic, false);
        // Do not wait for a critique to end.
        self.deps.critiques.interrupt_background();
    }

    fn settings(&self) -> Result<Settings, CatalogError> {
        self.deps.settings.load_settings()
    }

    /// Why it cannot work now, or `None`.
    fn pause_reason(&self, settings: &Settings) -> Result<Option<PauseReason>, CatalogError> {
        let status = self.deps.critiques.status()?;
        if let Some(problem) = status.problem {
            return Ok(Some(PauseReason::problem(problem)));
        }
        let (run_now, started) = {
            let state = self.state.lock().expect("background lock");
            (state.run_now, state.started)
        };
        if settings.idle.critic || settings.critic.intensity == CriticIntensity::Gentle {
            if self.deps.pipeline.status().queued > 0 {
                return Ok(Some(PauseReason::Import));
            }
            let analysis = self.deps.analysis.status();
            // It goes first when both waited for the same thing.
            if analysis.running || analysis.paused.is_some_and(|reason| reason.passes()) {
                return Ok(Some(PauseReason::Analysis));
            }
            if !run_now && self.deps.idle.computer().on_battery() {
                return Ok(Some(PauseReason::Battery));
            }
        }
        if !run_now
            && settings.idle.critic
            && let Some(reason) = self.deps.idle.waits(settings.idle, started)
        {
            return Ok(Some(reason));
        }
        // Once loaded, the model's own memory is not free any more.
        let needed = match self.deps.critiques.memory_needed()? {
            Some(needed) if !started => needed,
            Some(_) => 0,
            None => return Ok(None),
        };
        Ok((!self.deps.idle.has_memory(needed)).then_some(PauseReason::Memory))
    }

    fn plan(&self, settings: &CriticSettings) -> Result<Plan, CatalogError> {
        Plan::load(
            &*self.deps.catalog,
            &self.deps.critiques,
            &self.deps.series,
            settings,
        )
    }

    /// Keeps the computer awake while critiques are left that wait for it
    /// to be idle, or are being written then.
    fn keep_awake(&self, settings: &Settings, left: bool) {
        let idle = settings.idle;
        self.deps
            .idle
            .keep_awake(WaitingWork::Critic, left && idle.critic && idle.keep_awake);
    }

    /// Stops working for a while: the model leaves memory.
    fn rest(&self) {
        let started = std::mem::take(&mut self.state.lock().expect("background lock").started);
        if started {
            self.deps.critiques.release_model();
        }
    }

    /// Whether something is left that did not fail.
    fn has_work(&self, plan: &Plan) -> bool {
        let state = self.state.lock().expect("background lock");
        plan.next(&mut Vec::new(), &state.failed).is_some()
    }

    /// Does one thing: critiques the next photo, or says why it does not.
    pub fn step(&self) -> Result<Step, CatalogError> {
        let all = self.settings()?;
        let settings = all.critic.clone();
        {
            // Any change of settings gives what failed another try.
            let mut state = self.state.lock().expect("background lock");
            if state.failed_with.as_ref() != Some(&settings) {
                state.failed.clear();
                state.failures = 0;
                state.failed_with = Some(settings.clone());
            }
        }
        if !settings.enabled || !settings.background {
            self.rest();
            self.keep_awake(&all, false);
            self.state.lock().expect("background lock").run_now = false;
            if self.set_paused(None) {
                self.report();
            }
            return Ok(Step::Off);
        }
        let reason = self.pause_reason(&all)?;
        let mut plan = self.plan(&settings)?;
        // With nothing left there is nothing to wait for.
        if let Some(reason) = reason
            && (!reason.passes() || self.has_work(&plan))
        {
            self.rest();
            self.keep_awake(&all, reason.passes());
            if self.set_paused(Some(reason.clone())) {
                self.report_plan(&settings, &plan);
            }
            return Ok(Step::Paused(reason));
        }
        let cleared = self.clear_paused();
        let (next, reported) = {
            let mut guard = self.state.lock().expect("background lock");
            let state = &mut *guard;
            (
                plan.next(&mut state.on_screen, &state.failed),
                state.reported == plan.styles,
            )
        };
        let Some(pair) = next else {
            self.rest();
            self.keep_awake(&all, false);
            let ran_now = std::mem::take(&mut self.state.lock().expect("background lock").run_now);
            // A decision or a series changed what the rules match.
            if cleared || ran_now || !reported {
                self.report_plan(&settings, &plan);
            }
            return Ok(Step::Finished);
        };
        let Pair { photo, style } = pair;
        self.keep_awake(&all, true);
        if !self.state.lock().expect("background lock").started {
            self.deps.critiques.make_room();
        }
        {
            let mut state = self.state.lock().expect("background lock");
            // `stop` came while it planned.
            if state.stopped {
                return Ok(Step::Off);
            }
            state.running = true;
            state.started = true;
        }
        self.report_plan(&settings, &plan);
        let start = Instant::now();
        let result =
            self.deps
                .critiques
                .critique_in_background(photo, style, throttle(settings.intensity));
        let step = {
            let mut state = self.state.lock().expect("background lock");
            state.running = false;
            match result {
                Ok(Some(_)) => {
                    state.failures = 0;
                    state.recent.push_back(start.elapsed().as_secs_f32());
                    if state.recent.len() > RECENT {
                        state.recent.pop_front();
                    }
                    Step::Critiqued(photo, style)
                }
                Ok(None) => Step::Yielded(photo, style),
                Err(CritiqueError::Catalog(e)) => return Err(e),
                // The server went away: wait, the photo is fine.
                Err(e @ CritiqueError::Server(CriticError::Unreachable(_))) => {
                    let reason = PauseReason::problem(e);
                    state.paused = Some(reason.clone());
                    Step::Paused(reason)
                }
                Err(e) => {
                    state.failed.insert(pair);
                    state.failures += 1;
                    if state.failures >= MAX_FAILURES {
                        state.failures = 0;
                        let reason =
                            PauseReason::problem(format!("Several critiques in a row failed: {e}"));
                        state.paused = Some(reason.clone());
                        Step::Paused(reason)
                    } else {
                        Step::Failed(photo, style, e.to_string())
                    }
                }
            }
        };
        if matches!(step, Step::Critiqued(..)) {
            plan.done(pair);
            // Only the main style counts in the scores.
            if style == settings.preset {
                self.deps.series.notify();
            }
        }
        if self.settings().is_ok_and(|now| now.critic == settings) {
            self.report_plan(&settings, &plan);
        } else {
            // Changed (or turned off) meanwhile.
            self.report();
        }
        Ok(step)
    }

    /// Works in the background until stopped.
    pub fn start(self: &Arc<Self>) {
        if self.started.swap(true, Ordering::AcqRel) {
            return;
        }
        let worker = Arc::clone(self);
        std::thread::spawn(move || worker.run());
    }

    fn run(&self) {
        loop {
            let step = self.step();
            let wait = match step {
                Ok(Step::Critiqued(..)) => Duration::ZERO,
                Ok(Step::Failed(..)) => AFTER_FAILURE,
                // Let the user's critique take the critic first.
                Ok(Step::Yielded(..)) => YIELD_FOR,
                Ok(Step::Off | Step::Paused(_) | Step::Finished) | Err(_) => LOOK_AGAIN,
            };
            let mut state = self.state.lock().expect("background lock");
            if state.stopped {
                return;
            }
            if !wait.is_zero() {
                let (s, _) = self
                    .signal
                    .wait_timeout_while(state, wait, |s| !s.wake && !s.stopped)
                    .expect("background lock");
                state = s;
                if state.stopped {
                    return;
                }
            }
            state.wake = false;
        }
    }
}

#[cfg(test)]
mod style_tests;
#[cfg(test)]
pub(super) mod tests;
