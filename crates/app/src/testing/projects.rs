//! Projects kept in memory, over a [`MemoryCatalog`]'s photos and series.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::sync::{Arc, Mutex};

use picturesque_core::decision::Flag;
use picturesque_core::photo::{Photo, PhotoId};
use picturesque_core::projects::{Change, Membership, ProjectPhoto, StoredProject};

use super::MemoryCatalog;
use crate::library::PhotoQuery;
use crate::ports::catalog::CatalogError;
use crate::ports::projects::{
    PlaceCount, ProjectId, ProjectStore, ProjectStoreError, ProjectSummary,
};

#[derive(Debug, Clone, Default)]
struct Project {
    name: Option<String>,
    kept: bool,
    dismissed: bool,
    created: i64,
    photos: BTreeMap<PhotoId, Membership>,
}

impl Project {
    fn members(&self) -> impl Iterator<Item = PhotoId> + '_ {
        let photos = self.photos.iter();
        photos
            .filter(|(_, kind)| **kind != Membership::Removed)
            .map(|(id, _)| *id)
    }
}

/// Projects in memory. A photo is newer than a project when its id was not
/// given out yet when the project was made.
pub struct MemoryProjects {
    catalog: Arc<MemoryCatalog>,
    projects: Mutex<BTreeMap<ProjectId, Project>>,
}

impl std::fmt::Debug for MemoryProjects {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("MemoryProjects").finish_non_exhaustive()
    }
}

impl MemoryProjects {
    pub fn new(catalog: Arc<MemoryCatalog>) -> Self {
        Self {
            catalog,
            projects: Mutex::default(),
        }
    }

    fn photos(&self) -> Vec<Photo> {
        self.catalog.photos.lock().unwrap().clone()
    }

    /// Photo → (series, day its series starts).
    fn series(&self) -> HashMap<PhotoId, (PhotoId, Option<chrono::NaiveDate>)> {
        let series = self.catalog.series.lock().unwrap();
        series
            .iter()
            .flat_map(|s| {
                let day = s.group_start.map(|t| t.date());
                s.group_members.iter().map(move |id| (*id, (s.group, day)))
            })
            .collect()
    }

    /// The photos meant by a command, once all of them are known.
    fn chosen(
        &self,
        photos: &[PhotoId],
        whole_series: bool,
    ) -> Result<BTreeSet<PhotoId>, ProjectStoreError> {
        let known: HashSet<PhotoId> = self.photos().iter().map(|p| p.id).collect();
        if let Some(missing) = photos.iter().find(|id| !known.contains(id)) {
            return Err(ProjectStoreError::NoPhoto(*missing));
        }
        let mut chosen: BTreeSet<PhotoId> = photos.iter().copied().collect();
        if whole_series {
            let series = self.series();
            let of = |id: &PhotoId| series.get(id).map(|(s, _)| *s);
            let wanted: HashSet<PhotoId> = photos.iter().filter_map(of).collect();
            let more = series.iter().filter(|(_, (s, _))| wanted.contains(s));
            chosen.extend(more.map(|(id, _)| *id));
        }
        Ok(chosen)
    }

    /// Changes a project that is not deleted.
    fn change<T>(
        &self,
        id: ProjectId,
        change: impl FnOnce(&mut Project) -> T,
    ) -> Result<T, ProjectStoreError> {
        let mut projects = self.projects.lock().unwrap();
        let project = projects.get_mut(&id).filter(|p| !p.dismissed);
        project.map(change).ok_or(ProjectStoreError::NoProject(id))
    }

    fn insert(&self, projects: &mut BTreeMap<ProjectId, Project>, after: i64, new: Project) -> i64 {
        let newest = self.photos().iter().map(|p| p.id.0).max().unwrap_or(0);
        let id = projects.keys().copied().fold(after, i64::max) + 1;
        let created = 2 * newest + 1;
        projects.insert(id, Project { created, ..new });
        id
    }

    fn summary(&self, id: ProjectId, project: &Project, allowed: Option<&[i64]>) -> ProjectSummary {
        let photos: HashMap<PhotoId, Photo> =
            self.photos().into_iter().map(|p| (p.id, p)).collect();
        let series = self.series();
        let scores = self.catalog.scores.lock().unwrap();
        let decisions = self.catalog.decisions.lock().unwrap();
        // Deleted photos leave their projects.
        let members = || project.members().filter(|id| photos.contains_key(id));
        let days = members().filter_map(|id| {
            let own = photos[&id].metadata.captured_at.map(|t| t.local.date());
            let day = series.get(&id).and_then(|(_, day)| *day).or(own)?;
            Some(day.to_string())
        });
        let days: BTreeSet<String> = days.collect();
        let places = members().filter_map(|id| photos[&id].metadata.place.clone());
        let mut matching: Vec<PhotoId> = members()
            .filter(|id| allowed.is_none_or(|ids| ids.contains(&id.0)))
            .collect();
        let rank = |id: &PhotoId| {
            let rejected = decisions.get(id).is_some_and(|d| d.flag == Flag::Reject);
            (rejected, -scores.get(id).map_or(-1.0, |s| s.score))
        };
        matching.sort_by(|a, b| {
            let ((ra, sa), (rb, sb)) = (rank(a), rank(b));
            ra.cmp(&rb).then(sa.total_cmp(&sb)).then(a.cmp(b))
        });
        let of_series = matching.iter().filter_map(|id| series.get(id));
        let of_series: HashSet<PhotoId> = of_series.map(|(s, _)| *s).collect();
        ProjectSummary {
            id,
            name: project.name.clone(),
            kept: project.kept,
            places: places
                .map(|p| PlaceCount {
                    city: Some(p.city),
                    country: Some(p.country),
                    photos: 1,
                })
                .collect(),
            first_day: days.first().cloned(),
            last_day: days.last().cloned(),
            photos: matching.len() as u32,
            series: of_series.len() as u32,
            cover: matching.first().copied(),
        }
    }
}

impl ProjectStore for MemoryProjects {
    fn project_photos(&self) -> Result<Vec<ProjectPhoto>, CatalogError> {
        let series = self.series();
        Ok(self
            .photos()
            .iter()
            .map(|p| {
                let of = series.get(&p.id).copied();
                ProjectPhoto {
                    id: p.id,
                    taken: p.metadata.captured_at,
                    location: p.metadata.gps,
                    series: of.map(|(s, _)| s),
                    day: of.and_then(|(_, day)| day),
                    imported: 2 * p.id.0,
                }
            })
            .collect())
    }

    fn stored_projects(&self) -> Result<Vec<StoredProject>, CatalogError> {
        let projects = self.projects.lock().unwrap();
        Ok(projects
            .iter()
            .map(|(id, p)| StoredProject {
                id: *id,
                kept: p.kept,
                dismissed: p.dismissed,
                created: p.created,
                photos: p.photos.iter().map(|(id, kind)| (*id, *kind)).collect(),
            })
            .collect())
    }

    fn apply_changes(
        &self,
        changes: &[Change],
        after: ProjectId,
    ) -> Result<Vec<ProjectId>, CatalogError> {
        let mut projects = self.projects.lock().unwrap();
        let mut created = Vec::new();
        for change in changes {
            if let Change::Create(photos) = change {
                let photos = photos.iter().map(|id| (*id, Membership::Guess)).collect();
                let new = Project {
                    photos,
                    ..Project::default()
                };
                created.push(self.insert(&mut projects, after, new));
            }
        }
        for change in changes {
            match change {
                Change::Create(_) => {}
                Change::Update { id, add, remove } => {
                    if let Some(project) = projects.get_mut(id) {
                        for photo in add {
                            let kind = project.photos.entry(*photo);
                            kind.or_insert(Membership::Guess);
                        }
                        project.photos.retain(|photo, kind| {
                            *kind != Membership::Guess || !remove.contains(photo)
                        });
                    }
                }
                Change::Forget(id) => {
                    projects.remove(id);
                }
            }
        }
        Ok(created)
    }

    /// Only the `photo_ids` filter is honoured here.
    fn projects(&self, filter: Option<&PhotoQuery>) -> Result<Vec<ProjectSummary>, CatalogError> {
        let allowed = filter.and_then(|f| f.photo_ids.as_deref());
        let projects = self.projects.lock().unwrap();
        Ok(projects
            .iter()
            .filter(|(_, p)| !p.dismissed)
            .map(|(id, p)| self.summary(*id, p, allowed))
            .collect())
    }

    fn project(&self, id: ProjectId) -> Result<ProjectSummary, ProjectStoreError> {
        let project = self.change(id, |p| p.clone())?;
        Ok(self.summary(id, &project, None))
    }

    fn create_project(
        &self,
        name: Option<&str>,
        photos: &[PhotoId],
        whole_series: bool,
        after: ProjectId,
    ) -> Result<ProjectId, ProjectStoreError> {
        let chosen = self.chosen(photos, whole_series)?;
        let new = Project {
            name: name.map(str::to_owned),
            kept: true,
            photos: chosen
                .into_iter()
                .map(|id| (id, Membership::Added))
                .collect(),
            ..Project::default()
        };
        let mut projects = self.projects.lock().unwrap();
        Ok(self.insert(&mut projects, after, new))
    }

    fn rename_project(&self, id: ProjectId, name: Option<&str>) -> Result<(), ProjectStoreError> {
        self.change(id, |p| {
            p.name = name.map(str::to_owned);
            p.kept = true;
        })
    }

    fn keep_project(&self, id: ProjectId) -> Result<(), ProjectStoreError> {
        self.change(id, |p| p.kept = true)
    }

    fn set_dismissed(&self, id: ProjectId, dismissed: bool) -> Result<(), ProjectStoreError> {
        let mut projects = self.projects.lock().unwrap();
        let project = projects.get_mut(&id);
        project
            .map(|p| p.dismissed = dismissed)
            .ok_or(ProjectStoreError::NoProject(id))
    }

    fn add_to_project(
        &self,
        id: ProjectId,
        photos: &[PhotoId],
        whole_series: bool,
    ) -> Result<Vec<PhotoId>, ProjectStoreError> {
        self.change(id, |_| ())?;
        let chosen = self.chosen(photos, whole_series)?;
        self.change(id, |p| {
            p.kept = true;
            let had: HashSet<PhotoId> = p.members().collect();
            let added: Vec<PhotoId> = chosen.into_iter().filter(|id| !had.contains(id)).collect();
            p.photos
                .extend(added.iter().map(|id| (*id, Membership::Added)));
            added
        })
    }

    fn remove_from_project(
        &self,
        id: ProjectId,
        photos: &[PhotoId],
        whole_series: bool,
    ) -> Result<Vec<PhotoId>, ProjectStoreError> {
        self.change(id, |_| ())?;
        let chosen = self.chosen(photos, whole_series)?;
        self.change(id, |p| {
            p.kept = true;
            let removed: Vec<PhotoId> = p.members().filter(|id| chosen.contains(id)).collect();
            p.photos
                .extend(removed.iter().map(|id| (*id, Membership::Removed)));
            removed
        })
    }

    fn photo_projects(
        &self,
        photos: &[PhotoId],
    ) -> Result<Vec<(ProjectId, u32)>, ProjectStoreError> {
        let chosen = self.chosen(photos, false)?;
        let projects = self.projects.lock().unwrap();
        Ok(projects
            .iter()
            .filter(|(_, p)| !p.dismissed)
            .map(|(id, p)| {
                let photos = p.members().filter(|id| chosen.contains(id)).count();
                (*id, photos as u32)
            })
            .filter(|(_, photos)| *photos > 0)
            .collect())
    }
}
