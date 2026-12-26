//! Projects (ADR-0025): the photos of each, as suggested and as the user
//! decided.

use std::fmt;

use picturesque_core::photo::PhotoId;
use picturesque_core::projects::{Change, ProjectPhoto, StoredProject};

use super::catalog::CatalogError;
use crate::library::PhotoQuery;

/// A project's id.
pub type ProjectId = i64;

/// A project among the photos of a filter.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProjectSummary {
    pub id: ProjectId,
    pub name: Option<String>,
    /// Made, named, kept or changed by the user.
    pub kept: bool,
    /// Where its photos were taken, whether they match or not.
    pub places: Vec<PlaceCount>,
    /// First and last day of its photos, `YYYY-MM-DD`, whether they match
    /// or not.
    pub first_day: Option<String>,
    pub last_day: Option<String>,
    /// Its matching photos.
    pub photos: u32,
    /// Series among them.
    pub series: u32,
    /// The best of them: not rejected before rejected, then highest combined
    /// score, then lowest id.
    pub cover: Option<PhotoId>,
}

/// Photos of a project taken at one place; photos without a place are not
/// counted.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlaceCount {
    pub city: Option<String>,
    pub country: Option<String>,
    pub photos: u32,
}

/// Why a change to a project was refused or failed. Nothing was changed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ProjectStoreError {
    /// There is none with this id, or it is deleted.
    NoProject(ProjectId),
    NoPhoto(PhotoId),
    Catalog(CatalogError),
}

impl fmt::Display for ProjectStoreError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NoProject(id) => write!(f, "There is no project {id}."),
            Self::NoPhoto(id) => write!(f, "There is no photo {}.", id.0),
            Self::Catalog(e) => e.fmt(f),
        }
    }
}

impl std::error::Error for ProjectStoreError {}

impl From<CatalogError> for ProjectStoreError {
    fn from(e: CatalogError) -> Self {
        Self::Catalog(e)
    }
}

/// Storage of projects. Every change is one transaction. A deleted project
/// is kept but hidden: only `stored_projects` and `set_dismissed` see it.
pub trait ProjectStore: Send + Sync {
    /// What suggesting projects needs to know about every photo.
    fn project_photos(&self) -> Result<Vec<ProjectPhoto>, CatalogError>;
    /// Every project with its photos, also deleted ones.
    fn stored_projects(&self) -> Result<Vec<StoredProject>, CatalogError>;
    /// Applies the changes of a refresh and returns the ids of the created
    /// projects, all above `after`. Photos deleted meanwhile are left out,
    /// and what the user decided about a photo stays.
    fn apply_changes(
        &self,
        changes: &[Change],
        after: ProjectId,
    ) -> Result<Vec<ProjectId>, CatalogError>;
    /// Every project, in no particular order, with its photos matching
    /// `filter` (all when `None`).
    fn projects(&self, filter: Option<&PhotoQuery>) -> Result<Vec<ProjectSummary>, CatalogError>;
    /// One project with all its photos.
    fn project(&self, id: ProjectId) -> Result<ProjectSummary, ProjectStoreError>;
    /// Makes a project of the user, with an id above `after`. With
    /// `whole_series`, here and below, also every other photo of the
    /// photos' series counts as given.
    fn create_project(
        &self,
        name: Option<&str>,
        photos: &[PhotoId],
        whole_series: bool,
        after: ProjectId,
    ) -> Result<ProjectId, ProjectStoreError>;
    /// Names a project, or clears the name, and keeps it.
    fn rename_project(&self, id: ProjectId, name: Option<&str>) -> Result<(), ProjectStoreError>;
    /// Makes a suggestion the user's.
    fn keep_project(&self, id: ProjectId) -> Result<(), ProjectStoreError>;
    /// Deletes a project (hides it) or brings it back.
    fn set_dismissed(&self, id: ProjectId, dismissed: bool) -> Result<(), ProjectStoreError>;
    /// Adds photos to a project and keeps it; returns those that were not
    /// in it.
    fn add_to_project(
        &self,
        id: ProjectId,
        photos: &[PhotoId],
        whole_series: bool,
    ) -> Result<Vec<PhotoId>, ProjectStoreError>;
    /// Takes photos out of a project and keeps it; returns those that were
    /// in it.
    fn remove_from_project(
        &self,
        id: ProjectId,
        photos: &[PhotoId],
        whole_series: bool,
    ) -> Result<Vec<PhotoId>, ProjectStoreError>;
    /// The projects with any of `photos`, and how many of them, by id.
    fn photo_projects(
        &self,
        photos: &[PhotoId],
    ) -> Result<Vec<(ProjectId, u32)>, ProjectStoreError>;
}
