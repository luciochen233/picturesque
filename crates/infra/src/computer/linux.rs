//! Linux, through `/sys` and `/proc`.

use std::path::Path;
use std::time::Duration;

#[cfg(target_os = "linux")]
pub(super) use super::NoAwake as Awake;

pub(super) fn on_battery() -> bool {
    linux_on_battery(Path::new("/sys/class/power_supply"))
}

pub(super) fn idle_for() -> Option<Duration> {
    None
}

pub(super) fn screen_in_use() -> bool {
    false
}

pub(super) fn load() -> Option<f32> {
    let cores = std::thread::available_parallelism().map_or(1, |n| n.get());
    linux_load(&read("/proc/loadavg"), cores)
}

pub(super) fn free_memory() -> Option<u64> {
    linux_free_memory(&read("/proc/meminfo"))
}

fn read(path: &str) -> String {
    std::fs::read_to_string(path).unwrap_or_default()
}

/// On battery when a battery is discharging and no mains supply is online.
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

/// The first load average of `/proc/loadavg`, per core.
fn linux_load(loadavg: &str, cores: usize) -> Option<f32> {
    let load: f32 = loadavg.split_whitespace().next()?.parse().ok()?;
    Some(load / cores.max(1) as f32)
}

/// `MemAvailable` of `/proc/meminfo`, in bytes.
fn linux_free_memory(meminfo: &str) -> Option<u64> {
    let kb: u64 = meminfo
        .lines()
        .find_map(|l| l.strip_prefix("MemAvailable:"))?
        .split_whitespace()
        .next()?
        .parse()
        .ok()?;
    Some(kb * 1024)
}

#[cfg(test)]
mod tests {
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
    fn reads_load_and_free_memory() {
        assert_eq!(linux_load("2.00 1.00 0.50 1/900 4242\n", 8), Some(0.25));
        assert_eq!(linux_load("", 8), None);
        let meminfo = "MemTotal:       16000000 kB\nMemAvailable:    8000000 kB\n";
        assert_eq!(linux_free_memory(meminfo), Some(8_000_000 * 1024));
        assert_eq!(linux_free_memory(""), None);
    }
}
