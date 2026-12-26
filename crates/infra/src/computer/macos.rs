//! macOS, through its own command-line tools.

use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;

use super::Resources;

/// The running `caffeinate`, while the computer is kept awake.
#[derive(Debug, Default)]
pub(super) struct Awake(Mutex<Option<Child>>);

impl Awake {
    pub(super) fn keep(&self, on: bool) {
        let mut running = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if running.is_some() == on {
            return;
        }
        if let Some(mut child) = running.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
        if on {
            // -s: no system sleep on mains power; -w: ends with this app,
            // even if it crashes.
            *running = Command::new("/usr/bin/caffeinate")
                .args(["-s", "-w", &std::process::id().to_string()])
                .stdin(Stdio::null())
                .spawn()
                .ok();
        }
    }

    #[cfg(test)]
    pub(super) fn on(&self) -> bool {
        let mut running = self.0.lock().unwrap();
        running
            .as_mut()
            .is_some_and(|child| matches!(child.try_wait(), Ok(None)))
    }
}

impl Drop for Awake {
    fn drop(&mut self) {
        self.keep(false);
    }
}

/// What one of the system's tools prints; empty if it fails.
fn ask(tool: &str, args: &[&str]) -> String {
    Command::new(tool)
        .args(args)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
        .unwrap_or_default()
}

pub(super) fn on_battery() -> bool {
    pmset_on_battery(&ask("/usr/bin/pmset", &["-g", "batt"]))
}

pub(super) fn idle_for() -> Option<Duration> {
    ioreg_idle(&ask(
        "/usr/sbin/ioreg",
        &["-r", "-d", "1", "-c", "IOHIDSystem"],
    ))
}

pub(super) fn screen_in_use() -> bool {
    pmset_screen_in_use(&ask("/usr/bin/pmset", &["-g", "assertions"]))
}

pub(super) fn resources() -> Resources {
    sysctl_resources(&ask(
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

/// `ioreg` lists `"HIDIdleTime" = 85514333`: nanoseconds since the last
/// input.
fn ioreg_idle(output: &str) -> Option<Duration> {
    let (_, rest) = output.split_once("\"HIDIdleTime\" = ")?;
    let digits = rest.split(|c: char| !c.is_ascii_digit()).next()?;
    Some(Duration::from_nanos(digits.parse().ok()?))
}

/// `pmset -g assertions` sums up what apps ask of the system;
/// `PreventUserIdleDisplaySleep 1` means one keeps the screen on.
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

/// `pmset -g batt` starts with "Now drawing from 'Battery Power'" or
/// "'AC Power'" (or "'UPS Power'").
fn pmset_on_battery(output: &str) -> bool {
    output
        .lines()
        .next()
        .is_some_and(|line| line.contains("'Battery Power'"))
}

#[cfg(test)]
mod tests {
    use picturesque_app::ports::computer::Computer;

    use super::super::SystemComputer;
    use super::*;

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

    /// The tools exist and answer in the expected form.
    #[cfg(target_os = "macos")]
    #[test]
    fn this_mac_answers() {
        let mac = SystemComputer::default();
        assert!(mac.idle_for().is_some());
        assert!(mac.load().is_some_and(|l| l >= 0.0));
        assert!(mac.free_memory().is_some_and(|m| m > 0));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn this_mac_is_kept_awake_until_told_otherwise() {
        let mac = SystemComputer::default();
        assert!(!mac.awake.on());
        mac.keep_awake(true);
        mac.keep_awake(true);
        assert!(mac.awake.on());
        mac.keep_awake(false);
        assert!(!mac.awake.on());
    }

    #[test]
    fn reads_load_and_free_memory() {
        let mac = sysctl_resources("{ 5.00 5.49 5.50 }\n10\n68719476736\n50\n");
        assert_eq!(mac.load, Some(0.5));
        assert_eq!(mac.free_memory, Some(68_719_476_736 / 100 * 50));
        assert_eq!(sysctl_resources(""), Resources::default());
    }
}
