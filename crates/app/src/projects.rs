//! Projects: photos that belong together beyond one series, such as a
//! shoot, an event or a trip (ADR-0025). Guessed from when and where the
//! photos were taken, and made or changed by the user.

use serde::{Deserialize, Serialize};
use ts_rs::TS;

mod service;
#[cfg(test)]
mod tests;

pub use service::{MAX_NAME, ProjectError, ProjectService};

/// A project, as `projects` lists it.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ProjectView {
    #[ts(type = "number")]
    pub id: i64,
    /// `null` until the user names it: shown by its place and days.
    pub name: Option<String>,
    /// Where most of its photos were taken (a city, or the country when
    /// they come from several cities); `null` without locations.
    pub place: Option<String>,
    /// First and last day with its photos, `YYYY-MM-DD` (`calendar_days`);
    /// `null` when none is dated.
    pub first_day: Option<String>,
    pub last_day: Option<String>,
    /// Its photos matching the filter.
    pub photos: u32,
    /// Series among them.
    pub series: u32,
    /// The best of them: not rejected, highest combined score; `null` when
    /// none matches.
    #[ts(type = "number | null")]
    pub cover_id: Option<i64>,
    /// Suggested from time and place, and not yet kept, named or changed
    /// by the user.
    pub suggested: bool,
}

/// Arguments of `create_project`.
#[derive(Debug, Clone, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct CreateProjectArgs {
    /// `null` or blank: shown by its place and days.
    pub name: Option<String>,
    #[ts(type = "number[]")]
    pub photo_ids: Vec<i64>,
    /// Also add every other photo of these photos' series.
    #[serde(default)]
    #[ts(as = "Option<bool>", optional)]
    pub whole_series: bool,
}

/// Arguments of `rename_project`.
#[derive(Debug, Clone, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct RenameProjectArgs {
    #[ts(type = "number")]
    pub id: i64,
    /// `null` or blank clears the name.
    pub name: Option<String>,
}

/// Arguments of `keep_project`, `delete_project` and `restore_project`.
#[derive(Debug, Clone, Copy, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct ProjectArgs {
    #[ts(type = "number")]
    pub id: i64,
}

/// Arguments of `add_to_project` and `remove_from_project`.
#[derive(Debug, Clone, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct ProjectPhotosArgs {
    #[ts(type = "number")]
    pub id: i64,
    #[ts(type = "number[]")]
    pub photo_ids: Vec<i64>,
    /// Also every other photo of these photos' series.
    #[serde(default)]
    #[ts(as = "Option<bool>", optional)]
    pub whole_series: bool,
}

/// What `add_to_project` or `remove_from_project` did.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct ProjectChange {
    pub project: ProjectView,
    /// The photos that were added (were not in it before) or removed (were
    /// in it), for undo.
    #[ts(type = "number[]")]
    pub photo_ids: Vec<i64>,
}

/// Arguments of `photo_projects`.
#[derive(Debug, Clone, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct PhotoProjectsArgs {
    #[ts(type = "number[]")]
    pub photo_ids: Vec<i64>,
}

/// How many of the photos asked about are in a project.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub struct ProjectMembership {
    #[ts(type = "number")]
    pub project_id: i64,
    pub photos: u32,
}

/// Sent with `projects_changed`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub struct ProjectsStatus {
    /// Projects shown (made by the user or suggested).
    pub projects: usize,
}
