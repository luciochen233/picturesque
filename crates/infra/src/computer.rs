//! [`Computer`] from the operating system. macOS answers through its own
//! command-line tools (`ioreg`, `pmset`, `sysctl`), Linux through `/sys` and
//! `/proc`, Windows for power only. What cannot be read counts as unknown,
//! and power as mains.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use picturesque_app::ports::computer::Computer;

// Its parsing is tested on every system.
#[cfg(any(target_os = "linux", test))]
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "linux")]
use linux as platform;
#[cfg(target_os = "macos")]
use macos as platform;

/// How long an answer is used again: workers ask before every photo.
const FRESH_FOR: Duration = Duration::from_secs(5);

/// The last answer to one question.
#[derive(Debug)]
struct Answer<T>(Mutex<Option<(Instant, T)>>);

impl<T> Default for Answer<T> {
    fn default() -> Self {
        Self(Mutex::new(None))
    }
}

impl<T: Copy> Answer<T> {
    fn or_ask(&self, ask: impl FnOnce() -> T) -> T {
        let mut last = self.0.lock().unwrap_or_else(|e| e.into_inner());
        match *last {
            Some((at, answer)) if at.elapsed() < FRESH_FOR => answer,
            _ => last.insert((Instant::now(), ask())).1,
        }
    }
}

/// Processor and memory.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
struct Resources {
    load: Option<f32>,
    free_memory: Option<u64>,
}

#[derive(Debug, Default)]
pub struct SystemComputer {
    battery: Answer<bool>,
    idle: Answer<Option<Duration>>,
    screen: Answer<bool>,
    resources: Answer<Resources>,
    awake: platform::Awake,
}

impl Computer for SystemComputer {
    fn on_battery(&self) -> bool {
        self.battery.or_ask(platform::on_battery)
    }

    fn idle_for(&self) -> Option<Duration> {
        self.idle.or_ask(platform::idle_for)
    }

    fn screen_in_use(&self) -> bool {
        self.screen.or_ask(platform::screen_in_use)
    }

    fn load(&self) -> Option<f32> {
        self.resources.or_ask(platform::resources).load
    }

    fn free_memory(&self) -> Option<u64> {
        self.resources.or_ask(platform::resources).free_memory
    }

    fn keep_awake(&self, on: bool) {
        self.awake.keep(on);
    }
}

/// Keeps nothing awake: these systems have no simple way that needs no
/// other program.
#[cfg(not(target_os = "macos"))]
#[derive(Debug, Default)]
struct NoAwake;

#[cfg(not(target_os = "macos"))]
impl NoAwake {
    fn keep(&self, _on: bool) {}
}

#[cfg(windows)]
mod platform {
    pub(super) use super::NoAwake as Awake;
    use windows_sys::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};

    /// `ACLineStatus` when the computer is not plugged in.
    const AC_OFFLINE: u8 = 0;

    // The one foreign call in this module: it fills a plain struct we own.
    #[allow(unsafe_code)]
    pub(super) fn on_battery() -> bool {
        let mut status = SYSTEM_POWER_STATUS {
            ACLineStatus: 0,
            BatteryFlag: 0,
            BatteryLifePercent: 0,
            SystemStatusFlag: 0,
            BatteryLifeTime: 0,
            BatteryFullLifeTime: 0,
        };
        // SAFETY: `status` is a valid, writable SYSTEM_POWER_STATUS.
        let ok = unsafe { GetSystemPowerStatus(&mut status) } != 0;
        ok && status.ACLineStatus == AC_OFFLINE
    }

    pub(super) fn idle_for() -> Option<std::time::Duration> {
        None
    }

    pub(super) fn screen_in_use() -> bool {
        false
    }

    pub(super) fn resources() -> super::Resources {
        super::Resources::default()
    }
}

#[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
mod platform {
    pub(super) use super::NoAwake as Awake;

    pub(super) fn on_battery() -> bool {
        false
    }

    pub(super) fn idle_for() -> Option<std::time::Duration> {
        None
    }

    pub(super) fn screen_in_use() -> bool {
        false
    }

    pub(super) fn resources() -> super::Resources {
        super::Resources::default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_answer_is_used_again_for_a_while() {
        let answer = Answer::default();
        assert_eq!(answer.or_ask(|| 1), 1);
        assert_eq!(answer.or_ask(|| 2), 1);
        answer.0.lock().unwrap().as_mut().unwrap().0 -= FRESH_FOR;
        assert_eq!(answer.or_ask(|| 3), 3);
    }
}
