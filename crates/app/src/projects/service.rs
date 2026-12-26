//! Suggests projects in the background, and carries out what the user
//! decides about them.

use std::cmp::Reverse;
use std::collections::HashMap;
use std::fmt;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Mutex};

use picturesque_core::photo::PhotoId;
use picturesque_core::projects::{Change, refresh_projects};

use super::{
    CreateProjectArgs, PhotoProjectsArgs, ProjectArgs, ProjectChange, ProjectMembership,
    ProjectPhotosArgs, ProjectView, ProjectsStatus, RenameProjectArgs,
};
use crate::library::PhotoQuery;
use crate::ports::catalog::CatalogError;
use crate::ports::events::{AppEvent, EventSink};
use crate::ports::projects::{
    PlaceCount, ProjectId, ProjectStore, ProjectStoreError, ProjectSummary,
};
use crate::series::{DEBOUNCE, MAX_WAIT, settle};

/// A name is at most this many characters.
pub const MAX_NAME: usize = 100;

/// Why a decision about projects was refused or failed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ProjectError {
    NotFound(String),
    Invalid(String),
    Catalog(CatalogError),
}

impl fmt::Display for ProjectError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NotFound(m) | Self::Invalid(m) => f.write_str(m),
            Self::Catalog(e) => e.fmt(f),
        }
    }
}

impl std::error::Error for ProjectError {}

impl From<CatalogError> for ProjectError {
    fn from(e: CatalogError) -> Self {
        Self::Catalog(e)
    }
}

impl From<ProjectStoreError> for ProjectError {
    fn from(e: ProjectStoreError) -> Self {
        match e {
            ProjectStoreError::Catalog(e) => Self::Catalog(e),
            ProjectStoreError::NoProject(_) | ProjectStoreError::NoPhoto(_) => {
                Self::NotFound(e.to_string())
            }
        }
    }
}

/// Suggests projects and answers questions about them.
pub struct ProjectService {
    store: Arc<dyn ProjectStore>,
    events: Arc<dyn EventSink>,
    /// The highest id seen: the id of a suggestion that went is not given to
    /// another project while a window may still show the old one. Held
    /// during every change, so a refresh never undoes a decision made while
    /// it ran.
    last_id: Mutex<ProjectId>,
    stopping: AtomicBool,
    notify: Mutex<Option<Sender<()>>>,
}

impl fmt::Debug for ProjectService {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ProjectService").finish_non_exhaustive()
    }
}

impl ProjectService {
    pub fn new(store: Arc<dyn ProjectStore>, events: Arc<dyn EventSink>) -> Self {
        Self {
            store,
            events,
            last_id: Mutex::new(0),
            stopping: AtomicBool::new(false),
            notify: Mutex::new(None),
        }
    }

    /// Suggests projects again from the photos there are now. Returns
    /// whether any project changed.
    pub fn refresh(&self) -> Result<bool, CatalogError> {
        let photos = self.store.project_photos()?;
        let shown = {
            let mut last_id = self.last_id.lock().expect("projects lock");
            let stored = self.store.stored_projects()?;
            let changes = refresh_projects(&photos, &stored);
            if changes.is_empty() || self.stopping.load(Ordering::Relaxed) {
                return Ok(false);
            }
            let highest = stored.iter().map(|p| p.id).max().unwrap_or(0);
            *last_id = highest.max(*last_id);
            let created = self.store.apply_changes(&changes, *last_id)?;
            *last_id = created.iter().copied().fold(*last_id, ProjectId::max);
            let gone = changes.iter().filter(|c| matches!(c, Change::Forget(_)));
            stored.iter().filter(|p| !p.dismissed).count() + created.len() - gone.count()
        };
        self.events.emit(&AppEvent::ProjectsChanged(ProjectsStatus {
            projects: shown,
        }));
        Ok(true)
    }

    /// Every project with its photos matching `filter`: the newest last day
    /// first, those without dates last.
    pub fn projects(&self, filter: Option<&PhotoQuery>) -> Result<Vec<ProjectView>, CatalogError> {
        let mut projects = self.store.projects(filter)?;
        // `None` is less than any day.
        projects.sort_by(|a, b| {
            let key = |p: &ProjectSummary| (p.last_day.clone(), p.first_day.clone(), p.id);
            key(b).cmp(&key(a))
        });
        Ok(projects.into_iter().map(view).collect())
    }

    pub fn create(&self, args: &CreateProjectArgs) -> Result<ProjectView, ProjectError> {
        let name = clean_name(args.name.as_deref())?;
        if args.photo_ids.is_empty() {
            return Err(ProjectError::Invalid(
                "A project needs at least one photo.".into(),
            ));
        }
        let mut last_id = self.last_id.lock().expect("projects lock");
        let id = self.store.create_project(
            name.as_deref(),
            &photo_ids(&args.photo_ids),
            args.whole_series,
            *last_id,
        )?;
        *last_id = id.max(*last_id);
        self.view(id)
    }

    /// Names a project, or clears its name, and keeps it.
    pub fn rename(&self, args: &RenameProjectArgs) -> Result<ProjectView, ProjectError> {
        let name = clean_name(args.name.as_deref())?;
        let _changing = self.last_id.lock().expect("projects lock");
        self.store.rename_project(args.id, name.as_deref())?;
        self.view(args.id)
    }

    /// Makes a suggested project the user's.
    pub fn keep(&self, args: ProjectArgs) -> Result<ProjectView, ProjectError> {
        let _changing = self.last_id.lock().expect("projects lock");
        self.store.keep_project(args.id)?;
        self.view(args.id)
    }

    /// Hides a project; its photos stay.
    pub fn delete(&self, args: ProjectArgs) -> Result<(), ProjectError> {
        let _changing = self.last_id.lock().expect("projects lock");
        Ok(self.store.set_dismissed(args.id, true)?)
    }

    /// Brings a deleted project back as it was.
    pub fn restore(&self, args: ProjectArgs) -> Result<ProjectView, ProjectError> {
        let _changing = self.last_id.lock().expect("projects lock");
        self.store.set_dismissed(args.id, false)?;
        self.view(args.id)
    }

    pub fn add(&self, args: &ProjectPhotosArgs) -> Result<ProjectChange, ProjectError> {
        self.change(args, |photos| {
            self.store
                .add_to_project(args.id, photos, args.whole_series)
        })
    }

    pub fn remove(&self, args: &ProjectPhotosArgs) -> Result<ProjectChange, ProjectError> {
        self.change(args, |photos| {
            self.store
                .remove_from_project(args.id, photos, args.whole_series)
        })
    }

    fn change(
        &self,
        args: &ProjectPhotosArgs,
        change: impl FnOnce(&[PhotoId]) -> Result<Vec<PhotoId>, ProjectStoreError>,
    ) -> Result<ProjectChange, ProjectError> {
        let _changing = self.last_id.lock().expect("projects lock");
        // Without photos there is nothing to decide: a suggestion stays one.
        let changed = if args.photo_ids.is_empty() {
            Vec::new()
        } else {
            change(&photo_ids(&args.photo_ids))?
        };
        Ok(ProjectChange {
            project: self.view(args.id)?,
            photo_ids: changed.into_iter().map(|id| id.0).collect(),
        })
    }

    /// The projects any of the photos are in.
    pub fn of_photos(
        &self,
        args: &PhotoProjectsArgs,
    ) -> Result<Vec<ProjectMembership>, ProjectError> {
        let found = self.store.photo_projects(&photo_ids(&args.photo_ids))?;
        Ok(found
            .into_iter()
            .map(|(project_id, photos)| ProjectMembership { project_id, photos })
            .collect())
    }

    fn view(&self, id: ProjectId) -> Result<ProjectView, ProjectError> {
        Ok(view(self.store.project(id)?))
    }

    /// Asks the background worker to suggest projects again.
    pub fn notify(&self) {
        if let Some(tx) = self.notify.lock().expect("notify lock").as_ref() {
            let _ = tx.send(());
        }
    }

    /// Stops the background worker; a refresh in progress changes nothing
    /// any more.
    pub fn stop(&self) {
        self.stopping.store(true, Ordering::Relaxed);
        *self.notify.lock().expect("notify lock") = None;
    }

    /// Refreshes the suggestions once now and then whenever notified.
    pub fn start(self: &Arc<Self>) {
        self.stopping.store(false, Ordering::Relaxed);
        let (tx, rx) = channel();
        *self.notify.lock().expect("notify lock") = Some(tx);
        let service = Arc::clone(self);
        std::thread::spawn(move || {
            let _ = service.refresh();
            worker(&service, &rx);
        });
    }
}

fn worker(service: &ProjectService, rx: &Receiver<()>) {
    while rx.recv().is_ok() {
        if !settle(rx, DEBOUNCE, MAX_WAIT) {
            return;
        }
        let _ = service.refresh();
    }
}

fn photo_ids(ids: &[i64]) -> Vec<PhotoId> {
    ids.iter().copied().map(PhotoId).collect()
}

fn view(project: ProjectSummary) -> ProjectView {
    ProjectView {
        id: project.id,
        name: project.name,
        place: shared_place(&project.places),
        first_day: project.first_day,
        last_day: project.last_day,
        photos: project.photos,
        series: project.series,
        cover_id: project.cover.map(|id| id.0),
        suggested: !project.kept,
    }
}

/// The city most of the photos share, else the country most of them share.
pub(super) fn shared_place(places: &[PlaceCount]) -> Option<String> {
    let total: u32 = places.iter().map(|p| p.photos).sum();
    // Cities of the same name in two countries are two cities.
    type Key<'a> = (Option<&'a str>, Option<&'a str>);
    let most = |key: fn(&PlaceCount) -> Key<'_>| {
        let mut photos: HashMap<Key<'_>, u32> = HashMap::new();
        for place in places {
            *photos.entry(key(place)).or_default() += place.photos;
        }
        let (name, count) = photos.into_iter().min_by_key(|(k, n)| (Reverse(*n), *k))?;
        (2 * count > total).then_some(name.0?.to_owned())
    };
    most(|p| (p.city.as_deref(), p.country.as_deref()))
        .or_else(|| most(|p| (p.country.as_deref(), None)))
}

/// The name trimmed, `None` when blank; refused when too long.
fn clean_name(name: Option<&str>) -> Result<Option<String>, ProjectError> {
    let Some(name) = name.map(str::trim).filter(|n| !n.is_empty()) else {
        return Ok(None);
    };
    if name.chars().count() > MAX_NAME {
        return Err(ProjectError::Invalid(format!(
            "A name has at most {MAX_NAME} characters."
        )));
    }
    Ok(Some(name.to_owned()))
}
