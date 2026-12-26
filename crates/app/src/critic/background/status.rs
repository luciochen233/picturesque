//! The background critic's status: what the UI shows, and when the user
//! was last active.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use ts_rs::TS;

use super::BackgroundCritic;
use super::plan::Plan;
use crate::background::PauseReason;
use crate::ports::catalog::CatalogError;
use crate::ports::events::AppEvent;
use crate::settings::{CriticPreset, CriticSettings};

/// Returned by `background_critique_status` and sent as
/// `background_critique_progress`.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct BackgroundCritiqueStatus {
    /// Whether the background critic is turned on (with critiques on).
    pub enabled: bool,
    /// Whether it is writing a critique now.
    pub running: bool,
    /// Why it waits, or `null`.
    pub paused: Option<PauseReason>,
    /// Critiques, one per photo and style that runs for it, written with
    /// the current model and instructions. The counts below are of
    /// critiques too.
    pub critiqued: usize,
    /// Written with another model or older instructions, to be redone.
    pub stale: usize,
    /// Not written yet.
    pub missing: usize,
    /// Of the stale and missing ones, those skipped this session because
    /// they failed.
    pub failed: usize,
    /// Critiques it covers.
    pub total: usize,
    /// The same for each style that runs, the main style first; empty while
    /// the background critic is off.
    pub styles: Vec<StyleProgress>,
    /// Average time of recent background critiques.
    pub seconds_per_photo: Option<f32>,
    /// Estimated time to finish, from that average.
    #[ts(type = "number | null")]
    pub seconds_left: Option<u64>,
}

/// How far the background critic is with one style.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub struct StyleProgress {
    pub style: CriticPreset,
    pub critiqued: usize,
    pub stale: usize,
    pub missing: usize,
    /// Photos its rule matches, rejects excluded.
    pub total: usize,
}

/// When the user last used the app (`report_activity`).
#[derive(Debug)]
pub struct Activity(Mutex<Instant>);

impl Default for Activity {
    fn default() -> Self {
        Self(Mutex::new(Instant::now()))
    }
}

impl Activity {
    pub fn touch(&self) {
        *self.0.lock().expect("activity lock") = Instant::now();
    }

    /// Pretends the last activity was at `at` (tests).
    #[cfg(test)]
    pub fn since(&self, at: Instant) {
        *self.0.lock().expect("activity lock") = at;
    }

    pub fn idle_for(&self) -> Duration {
        self.0.lock().expect("activity lock").elapsed()
    }
}

impl BackgroundCritic {
    /// Sets why it waits; reports it if that changed.
    pub(super) fn set_paused(&self, reason: Option<PauseReason>) {
        let changed = {
            let mut state = self.state.lock().expect("background lock");
            let changed = state.paused != reason;
            state.paused = reason;
            changed
        };
        if changed {
            self.report();
        }
    }

    /// Clears the reason it waited, without reporting; whether there was
    /// one.
    pub(super) fn clear_paused(&self) -> bool {
        self.state
            .lock()
            .expect("background lock")
            .paused
            .take()
            .is_some()
    }

    pub fn status(&self) -> Result<BackgroundCritiqueStatus, CatalogError> {
        let settings = self.critic_settings()?;
        Ok(self.status_of(&settings, &self.plan(&settings)?))
    }

    fn status_of(&self, settings: &CriticSettings, plan: &Plan) -> BackgroundCritiqueStatus {
        let sum = |of: fn(&StyleProgress) -> usize| plan.styles.iter().map(of).sum::<usize>();
        let (stale, missing) = (sum(|s| s.stale), sum(|s| s.missing));
        let state = self.state.lock().expect("background lock");
        let seconds_per_photo = (!state.recent.is_empty())
            .then(|| state.recent.iter().sum::<f32>() / state.recent.len() as f32);
        BackgroundCritiqueStatus {
            enabled: settings.enabled && settings.background,
            running: state.running,
            paused: state.paused.clone(),
            critiqued: sum(|s| s.critiqued),
            stale,
            missing,
            failed: plan.count(&state.failed),
            total: sum(|s| s.total),
            styles: plan.styles.clone(),
            seconds_per_photo,
            seconds_left: seconds_per_photo.map(|s| (s * (missing + stale) as f32).round() as u64),
        }
    }

    /// Sends the status to the UI.
    pub fn report(&self) {
        if let Ok(settings) = self.critic_settings()
            && let Ok(plan) = self.plan(&settings)
        {
            self.report_plan(&settings, &plan);
        }
    }

    /// The same from a plan at hand: loading one takes a while in a large
    /// library.
    pub(super) fn report_plan(&self, settings: &CriticSettings, plan: &Plan) {
        let status = self.status_of(settings, plan);
        self.state.lock().expect("background lock").reported = status.styles.clone();
        self.deps
            .events
            .emit(&AppEvent::BackgroundCritiqueProgress(status));
    }
}
