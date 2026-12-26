//! What the computer and its user are doing, so that background work can
//! wait until it disturbs nobody (`background`).

use std::time::Duration;

pub trait Computer: Send + Sync {
    /// `true` only when known to run on battery.
    fn on_battery(&self) -> bool;

    /// How long nobody has touched keyboard, mouse or trackpad, in any
    /// app; `None` where it is not known.
    fn idle_for(&self) -> Option<Duration>;

    /// Whether an app keeps the screen on: a film, a call, a presentation.
    fn screen_in_use(&self) -> bool;

    /// The share of the processor that is in use, 0 to 1 (more when work
    /// queues up, on systems that only tell the load); `None` where the
    /// system does not say. May take a second.
    fn load(&self) -> Option<f32>;

    /// Bytes of memory programs can still take; `None` where it is not
    /// known.
    fn free_memory(&self) -> Option<u64>;

    /// Keeps the computer from going to sleep on its own while it is
    /// plugged in, until told otherwise; the screen may turn off. Does
    /// nothing where the system offers no way.
    fn keep_awake(&self, on: bool);
}
