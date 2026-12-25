//! The API's types for merging and splitting series by hand.

use std::fmt;

use picturesque_core::photo::PhotoId;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::ports::catalog::CatalogError;

/// Arguments of `merge_series`: the series of all these photos become one
/// (photos in no series join as they are).
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct MergeSeriesArgs {
    #[ts(type = "number[]")]
    pub photo_ids: Vec<i64>,
}

/// Arguments of `split_series`: breaks a photo's series in two.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct SplitSeriesArgs {
    /// Any photo of the series.
    #[ts(type = "number")]
    pub photo_id: i64,
    /// The photo the second half starts with; `null` finds the place where
    /// the photos differ most.
    #[ts(type = "number | null")]
    #[serde(default)]
    pub before: Option<i64>,
}

/// Which hand-made series a photo is in; `null` leaves it to the automatic
/// grouping.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct SeriesAssignment {
    #[ts(type = "number")]
    pub photo_id: i64,
    #[ts(type = "number | null")]
    pub group: Option<i64>,
}

/// Arguments of `assign_series`: puts photos back where they were (the
/// `before` of a [`RegroupResult`]), to undo or redo.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct AssignSeriesArgs {
    pub assignments: Vec<SeriesAssignment>,
}

/// A series after merging or splitting.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct RegroupedSeries {
    /// `null` for a single photo, which is in no series.
    #[ts(type = "number | null")]
    pub series_id: Option<i64>,
    /// In capture order.
    #[ts(type = "number[]")]
    pub photo_ids: Vec<i64>,
    /// The best photo picked for it.
    #[ts(type = "number | null")]
    pub best_photo_id: Option<i64>,
    pub likeliness: Option<f32>,
}

/// What `merge_series`, `split_series`, `reset_series` and `assign_series`
/// did.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct RegroupResult {
    /// The series the photos are in now, in capture order.
    pub series: Vec<RegroupedSeries>,
    /// Where the changed photos were, for undo.
    pub before: Vec<SeriesAssignment>,
    /// Where they are now, for redo.
    pub after: Vec<SeriesAssignment>,
}

/// Failure of a regroup.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RegroupError {
    /// The request makes no sense; the message is for users.
    Invalid(String),
    NotFound(PhotoId),
    Catalog(CatalogError),
}

impl fmt::Display for RegroupError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Invalid(message) => f.write_str(message),
            Self::NotFound(id) => write!(f, "There is no photo {}.", id.0),
            Self::Catalog(e) => e.fmt(f),
        }
    }
}

impl std::error::Error for RegroupError {}

impl From<CatalogError> for RegroupError {
    fn from(e: CatalogError) -> Self {
        Self::Catalog(e)
    }
}
