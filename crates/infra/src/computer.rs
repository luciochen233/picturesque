//! [`Computer`] from the operating system. macOS answers through its own
//! command-line tools (`ioreg`, `pmset`, `sysctl`), Linux through `/sys` and
//! `/proc`, Windows for power only. What cannot be read counts as unknown,
//! and power as mains.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use picturesque_app::ports::computer::Computer;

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
}

#[cfg(target_os = "linux")]
mod platform {
    use std::path::Path;
    use std::time::Duration;

    use super::Resources;

    pub(super) fn on_battery() -> bool {
        super::linux_on_battery(Path::new("/sys/class/power_supply"))
    }

    pub(super) fn idle_for() -> Option<Duration> {
        None
    }

    pub(super) fn screen_in_use() -> bool {
        false
    }

    pub(super) fn resources() -> Resources {
        let read = |path| std::fs::read_to_string(path).unwrap_or_default();
        let cores = std::thread::available_parallelism().map_or(1, |n| n.get());
        super::linux_resources(&read("/proc/loadavg"), &read("/proc/meminfo"), cores)
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use std::time::Duration;

    use super::Resources;

    /// What one of the system's tools prints; empty if it fails.
    fn ask(tool: &str, args: &[&str]) -> String {
        std::process::Command::new(tool)
            .args(args)
            .output()
            .ok()
            .filter(|o| o.status.success())
            .map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
            .unwrap_or_default()
    }

    pub(super) fn on_battery() -> bool {
        super::pmset_on_battery(&ask("/usr/bin/pmset", &["-g", "batt"]))
    }

    pub(super) fn idle_for() -> Option<Duration> {
        super::ioreg_idle(&ask(
            "/usr/sbin/ioreg",
            &["-r", "-d", "1", "-c", "IOHIDSystem"],
        ))
    }

    pub(super) fn screen_in_use() -> bool {
        super::pmset_screen_in_use(&ask("/usr/bin/pmset", &["-g", "assertions"]))
    }

    pub(super) fn resources() -> Resources {
        super::sysctl_resources(&ask(
            "/usr/sbin/sysctl",
            &[
                "-n",
                "vm.loadavg",
                "hw.ncpu",
                "hw.memsize",
                "kern.memorystatus_level",
            ],
        ))
    }
}

#[cfg(windows)]
mod platform {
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

/// On battery when a battery is discharging and no mains supply is online.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
fn linux_on_battery(supplies: &std::path::Path) -> bool {
    let Ok(entries) = std::fs::read_dir(supplies) else {
        return false;
    };
    let read = |dir: &std::path::Path, name: &str| {
        std::fs::read_to_string(dir.join(name))
            .map(|s| s.trim().to_owned())
            .unwrap_or_default()
    };
    let mut discharging = false;
    for entry in entries.flatten() {
        let dir = entry.path();
        match read(&dir, "type").as_str() {
            "Mains" if read(&dir, "online") == "1" => return false,
            "Battery" if read(&dir, "status") == "Discharging" => discharging = true,
            _ => {}
        }
    }
    discharging
}

/// `pmset -g batt` starts with "Now drawing from 'Battery Power'" or
/// "'AC Power'" (or "'UPS Power'").
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn pmset_on_battery(output: &str) -> bool {
    output
        .lines()
        .next()
        .is_some_and(|line| line.contains("'Battery Power'"))
}

/// `ioreg` lists `"HIDIdleTime" = 85514333`: nanoseconds since the last
/// input.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn ioreg_idle(output: &str) -> Option<Duration> {
    let (_, rest) = output.split_once("\"HIDIdleTime\" = ")?;
    let digits = rest.split(|c: char| !c.is_ascii_digit()).next()?;
    Some(Duration::from_nanos(digits.parse().ok()?))
}

/// `pmset -g assertions` sums up what apps ask of the system;
/// `PreventUserIdleDisplaySleep 1` means one keeps the screen on.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn pmset_screen_in_use(output: &str) -> bool {
    output.lines().any(|line| {
        let mut words = line.split_whitespace();
        words.next() == Some("PreventUserIdleDisplaySleep")
            && words.next().is_some_and(|n| n != "0")
            && words.next().is_none()
    })
}

/// `sysctl -n` prints a line each: the load averages (`{ 3.86 5.49 5.50 }`),
/// the cores, the memory in bytes and the share of it that is free, in
/// percent.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn sysctl_resources(output: &str) -> Resources {
    let mut lines = output.lines();
    let load: Option<f32> = lines
        .next()
        .and_then(|l| l.trim_matches(['{', '}', ' ']).split_whitespace().next())
        .and_then(|n| n.parse().ok());
    let mut number = || -> Option<u64> { lines.next()?.trim().parse().ok() };
    let (cores, memory, free) = (number(), number(), number());
    Resources {
        load: load
            .zip(cores.filter(|c| *c > 0))
            .map(|(l, c)| l / c as f32),
        free_memory: memory.zip(free).map(|(m, percent)| m / 100 * percent),
    }
}

/// From `/proc/loadavg` and `/proc/meminfo`.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
fn linux_resources(loadavg: &str, meminfo: &str, cores: usize) -> Resources {
    let load: Option<f32> = loadavg
        .split_whitespace()
        .next()
        .and_then(|n| n.parse().ok());
    let available: Option<u64> = meminfo
        .lines()
        .find_map(|l| l.strip_prefix("MemAvailable:"))
        .and_then(|l| l.split_whitespace().next())
        .and_then(|n| n.parse().ok());
    Resources {
        load: load.map(|l| l / cores.max(1) as f32),
        free_memory: available.map(|kb| kb * 1024),
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;

    fn supply(root: &Path, name: &str, files: &[(&str, &str)]) {
        let dir = root.join(name);
        std::fs::create_dir_all(&dir).unwrap();
        for (file, value) in files {
            std::fs::write(dir.join(file), format!("{value}\n")).unwrap();
        }
    }

    #[test]
    fn reads_linux_batteries_and_mains() {
        let root = tempfile::tempdir().unwrap();
        // A desktop: no supplies at all.
        assert!(!linux_on_battery(root.path()));
        supply(
            root.path(),
            "BAT0",
            &[("type", "Battery"), ("status", "Discharging")],
        );
        supply(root.path(), "AC", &[("type", "Mains"), ("online", "0")]);
        assert!(linux_on_battery(root.path()));
        supply(root.path(), "AC", &[("type", "Mains"), ("online", "1")]);
        assert!(!linux_on_battery(root.path()));
        assert!(!linux_on_battery(&root.path().join("missing")));
    }

    #[test]
    fn reads_pmset_output() {
        let cases = [
            (
                "Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t80%; discharging; 4:10 remaining present: true\n",
                true,
            ),
            (
                "Now drawing from 'AC Power'\n -InternalBattery-0 (id=1)\t100%; charged; 0:00 remaining present: true\n",
                false,
            ),
            ("Now drawing from 'UPS Power'\n", false),
            // A Mac mini: no battery listed.
            ("Now drawing from 'AC Power'\n", false),
            ("", false),
        ];
        for (output, expected) in cases {
            assert_eq!(pmset_on_battery(output), expected, "{output:?}");
        }
    }

    #[test]
    fn reads_the_time_since_the_last_input() {
        let output = "+-o IOHIDSystem  <class IOHIDSystem, id 0x1>\n    {\n      \
                      \"HIDIdleTime\" = 900000000000\n      \"Other\" = 1\n";
        assert_eq!(ioreg_idle(output), Some(Duration::from_secs(900)));
        assert_eq!(ioreg_idle("+-o IOHIDSystem\n"), None);
        assert_eq!(ioreg_idle(""), None);
    }

    #[test]
    fn reads_whether_an_app_keeps_the_screen_on() {
        let output = |n: u8| {
            format!(
                "2026-12-26 10:41:15 -0800 \nAssertion status system-wide:\n   \
                 UserIsActive                   1\n   \
                 PreventUserIdleDisplaySleep    {n}\n   \
                 PreventUserIdleSystemSleep     1\nListed by owning process:\n   \
                 pid 1(x): PreventUserIdleDisplaySleep named: \"y\"\n"
            )
        };
        assert!(pmset_screen_in_use(&output(1)));
        assert!(!pmset_screen_in_use(&output(0)));
        assert!(!pmset_screen_in_use(""));
    }

    #[test]
    fn reads_load_and_free_memory() {
        let mac = sysctl_resources("{ 5.00 5.49 5.50 }\n10\n68719476736\n50\n");
        assert_eq!(mac.load, Some(0.5));
        assert_eq!(mac.free_memory, Some(68_719_476_736 / 100 * 50));
        assert_eq!(sysctl_resources(""), Resources::default());

        let linux = linux_resources(
            "2.00 1.00 0.50 1/900 4242\n",
            "MemTotal:       16000000 kB\nMemAvailable:    8000000 kB\n",
            8,
        );
        assert_eq!(linux.load, Some(0.25));
        assert_eq!(linux.free_memory, Some(8_000_000 * 1024));
        assert_eq!(linux_resources("", "", 8), Resources::default());
    }

    #[test]
    fn an_answer_is_used_again_for_a_while() {
        let answer = Answer::default();
        assert_eq!(answer.or_ask(|| 1), 1);
        assert_eq!(answer.or_ask(|| 2), 1);
        answer.0.lock().unwrap().as_mut().unwrap().0 -= FRESH_FOR;
        assert_eq!(answer.or_ask(|| 3), 3);
    }

    /// The tools exist and answer in the expected form.
    #[cfg(target_os = "macos")]
    #[test]
    fn this_mac_answers() {
        let mac = SystemComputer::default();
        assert!(mac.idle_for().is_some());
        assert!(mac.load().is_some_and(|l| l >= 0.0));
        assert!(mac.free_memory().is_some_and(|m| m > 0));
    }
}
