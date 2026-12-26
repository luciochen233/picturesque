//! Why background work waits (`docs/features/background-work.rst`).

use std::fmt;

use serde::Serialize;
use ts_rs::TS;

/// Why analysis or the background critic waits. The UI words it in the
/// user's language; [`fmt::Display`] is English, for logs and tests.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case")]
#[ts(export)]
pub enum PauseReason {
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
}

impl fmt::Display for PauseReason {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::Import => "photos are being imported",
            Self::Analysis => "photos are being analyzed",
            Self::Battery => "the computer runs on battery",
            Self::CacheFull => "the disk holding the thumbnail cache is full",
            Self::CatalogFull => "the disk holding the catalog is full",
            Self::Problem { message } => message,
        })
    }
}
