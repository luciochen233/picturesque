//! When background work may run, and why it waits
//! (`docs/features/background-work.rst`).
//!
//! Work that waits for an idle computer ([`IdleSettings`]) starts once
//! nobody has touched it for a while, it is plugged in, no app keeps the
//! screen on and the processor has little else to do. It stops when any of
//! that ends, except the last: from then on its own work is the load.

use std::fmt;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::ports::computer::Computer;
use crate::settings::IdleSettings;

/// How often waiting work looks again whether it can start.
pub const LOOK_AGAIN: Duration = Duration::from_secs(30);

/// Memory that background work leaves to other programs, in bytes.
const SPARE_MEMORY: u64 = 2_000_000_000;

/// The share of the processor other programs may use when work that waits
/// for an idle computer starts.
const BUSY: f32 = 0.5;

/// Why analysis or the background critic waits. The UI words it in the
/// user's language; [`fmt::Display`] is English, for logs and tests.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case")]
#[ts(export)]
pub enum PauseReason {
    /// The computer is in use: until nobody has touched it for this long.
    InUse { minutes: u32 },
    /// An app keeps the screen on: a film, a call, a presentation.
    ScreenInUse,
    /// Other programs keep the processor busy.
    Busy,
    /// Too little memory is free for the critic's model.
    Memory,
    /// Photos are being imported.
    Import,
    /// Photos are being analyzed.
    Analysis,
    /// The computer runs on battery.
    Battery,
    /// The disk holding the thumbnail cache is full.
    CacheFull,
    /// The disk holding the catalog is full.
    CatalogFull,
    /// Something the user has to put right; the message says what.
    Problem { message: String },
}

impl PauseReason {
    pub fn problem(message: impl fmt::Display) -> Self {
        Self::Problem {
            message: message.to_string(),
        }
    }

    /// Whether it ends without anybody doing something about it.
    pub fn passes(&self) -> bool {
        !matches!(
            self,
            Self::Battery | Self::CacheFull | Self::CatalogFull | Self::Problem { .. }
        )
    }
}

impl fmt::Display for PauseReason {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::InUse { minutes } => {
                return write!(f, "nobody must use the computer for {minutes} minutes");
            }
            Self::ScreenInUse => "an app keeps the screen on",
            Self::Busy => "other programs keep the processor busy",
            Self::Memory => "too little memory is free for the model",
            Self::Import => "photos are being imported",
            Self::Analysis => "photos are being analyzed",
            Self::Battery => "the computer runs on battery",
            Self::CacheFull => "the disk holding the thumbnail cache is full",
            Self::CatalogFull => "the disk holding the catalog is full",
            Self::Problem { message } => message,
        })
    }
}

/// Work that can be told not to wait (`run_now`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum WaitingWork {
    Analysis,
    Critic,
}

/// Arguments of `run_now`.
#[derive(Debug, Clone, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct RunNowArgs {
    pub work: WaitingWork,
    /// `false` lets it wait again.
    pub now: bool,
}

/// When the user last used the app (`report_activity`); counts where the
/// system does not say when the computer was last used.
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

    fn idle_for(&self) -> Duration {
        self.0.lock().expect("activity lock").elapsed()
    }
}

/// Decides whether work that waits for an idle computer may run.
pub struct IdleGate {
    computer: Arc<dyn Computer>,
    activity: Activity,
    /// The work the computer is kept awake for.
    awake_for: Mutex<Vec<WaitingWork>>,
}

impl fmt::Debug for IdleGate {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("IdleGate").finish_non_exhaustive()
    }
}

impl IdleGate {
    pub fn new(computer: Arc<dyn Computer>) -> Self {
        Self {
            computer,
            activity: Activity::default(),
            awake_for: Mutex::default(),
        }
    }

    pub fn activity(&self) -> &Activity {
        &self.activity
    }

    pub fn computer(&self) -> &dyn Computer {
        &*self.computer
    }

    /// Keeps the computer awake for `work`, or no longer; other work may
    /// still need it.
    pub fn keep_awake(&self, work: WaitingWork, on: bool) {
        let mut works = self.awake_for.lock().expect("awake lock");
        if works.contains(&work) == on {
            return;
        }
        works.retain(|w| *w != work);
        if on {
            works.push(work);
        }
        self.computer.keep_awake(!works.is_empty());
    }

    /// Whether `needed` more bytes of memory leave enough for other
    /// programs. True where the system does not say.
    pub fn has_memory(&self, needed: u64) -> bool {
        self.computer
            .free_memory()
            .is_none_or(|free| free >= needed + SPARE_MEMORY)
    }

    /// Why such work waits, or `None` when it may run. `started`: it runs
    /// already, so a busy processor is its own doing.
    pub fn waits(&self, settings: IdleSettings, started: bool) -> Option<PauseReason> {
        let idle = self
            .computer
            .idle_for()
            .unwrap_or_else(|| self.activity.idle_for());
        let minutes = settings.minutes;
        if idle < Duration::from_secs(u64::from(minutes) * 60) {
            Some(PauseReason::InUse { minutes })
        } else if self.computer.on_battery() {
            Some(PauseReason::Battery)
        } else if self.computer.screen_in_use() {
            Some(PauseReason::ScreenInUse)
        } else if !started && self.computer.load().is_some_and(|load| load > BUSY) {
            Some(PauseReason::Busy)
        } else {
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::Ordering;

    use super::*;
    use crate::testing::FakeComputer;

    const SETTINGS: IdleSettings = IdleSettings {
        minutes: 15,
        critic: true,
        analysis: true,
        keep_awake: true,
    };

    #[test]
    fn waits_until_the_computer_is_free() {
        type Change = fn(&FakeComputer);
        let cases: [(&str, Change, Option<PauseReason>); 6] = [
            ("free", |_| {}, None),
            (
                "used 14 minutes ago",
                |c| *c.idle.lock().unwrap() = Some(Duration::from_secs(14 * 60)),
                Some(PauseReason::InUse { minutes: 15 }),
            ),
            (
                "used 15 minutes ago",
                |c| *c.idle.lock().unwrap() = Some(Duration::from_secs(15 * 60)),
                None,
            ),
            (
                "on battery",
                |c| c.battery.store(true, Ordering::Relaxed),
                Some(PauseReason::Battery),
            ),
            (
                "a film",
                |c| c.screen_in_use.store(true, Ordering::Relaxed),
                Some(PauseReason::ScreenInUse),
            ),
            (
                "another program at work",
                |c| *c.load.lock().unwrap() = 0.8,
                Some(PauseReason::Busy),
            ),
        ];
        for (name, change, expected) in cases {
            let computer = Arc::new(FakeComputer::default());
            change(&computer);
            let gate = IdleGate::new(computer);
            assert_eq!(gate.waits(SETTINGS, false), expected, "{name}");
        }
    }

    #[test]
    fn leaves_memory_to_other_programs() {
        let computer = Arc::new(FakeComputer::default());
        let gate = IdleGate::new(computer.clone());
        for (free, enough) in [(5_900_000_000, false), (6_000_000_000, true)] {
            *computer.memory.lock().unwrap() = Some(free);
            assert_eq!(gate.has_memory(4_000_000_000), enough, "{free}");
        }
    }

    #[test]
    fn keeps_the_computer_awake_while_any_work_needs_it() {
        let computer = Arc::new(FakeComputer::default());
        let gate = IdleGate::new(computer.clone());
        for (work, on, awake) in [
            (WaitingWork::Critic, true, true),
            (WaitingWork::Analysis, true, true),
            (WaitingWork::Critic, false, true),
            (WaitingWork::Analysis, false, false),
        ] {
            gate.keep_awake(work, on);
            assert_eq!(computer.awake.load(Ordering::Relaxed), awake, "{work:?}");
        }
    }

    #[test]
    fn its_own_load_does_not_stop_it() {
        let computer = Arc::new(FakeComputer::default());
        *computer.load.lock().unwrap() = 1.0;
        let gate = IdleGate::new(computer);
        assert_eq!(gate.waits(SETTINGS, true), None);
    }

    #[test]
    fn counts_the_use_of_the_app_where_the_system_does_not_say() {
        struct Silent;
        impl Computer for Silent {
            fn on_battery(&self) -> bool {
                false
            }
            fn idle_for(&self) -> Option<Duration> {
                None
            }
            fn screen_in_use(&self) -> bool {
                false
            }
            fn load(&self) -> Option<f32> {
                None
            }
            fn free_memory(&self) -> Option<u64> {
                None
            }
            fn keep_awake(&self, _on: bool) {}
        }
        let gate = IdleGate::new(Arc::new(Silent));
        assert!(gate.waits(SETTINGS, false).is_some());
        *gate.activity.0.lock().unwrap() -= Duration::from_secs(16 * 60);
        assert_eq!(gate.waits(SETTINGS, false), None);
    }
}
