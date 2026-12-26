//! Bringing the stored projects up to date with what the photos suggest
//! now, without touching what the user decided.

use std::cmp::Reverse;
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use super::{ProjectPhoto, Suggestion, suggest_projects};
use crate::photo::PhotoId;

/// How a photo came to be in a project, or left it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Membership {
    /// Guessed from time and place.
    Guess,
    /// Added by the user.
    Added,
    /// Taken out by the user: not in the project, and never guessed into it.
    Removed,
}

/// A project as stored.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StoredProject {
    pub id: i64,
    /// Made, named, kept or changed by the user.
    pub kept: bool,
    /// Deleted by the user.
    pub dismissed: bool,
    /// When it was made, on the scale of [`ProjectPhoto::imported`].
    pub created: i64,
    pub photos: Vec<(PhotoId, Membership)>,
}

/// A change to the stored projects; the photos are guesses.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Change {
    /// A new suggestion.
    Create(Vec<PhotoId>),
    /// Photos join and leave a project.
    Update {
        id: i64,
        add: Vec<PhotoId>,
        remove: Vec<PhotoId>,
    },
    /// A suggestion the user never touched is not likely any more.
    Forget(i64),
}

/// What to change so that `stored` follows the projects `photos` suggest.
///
/// - A suggestion the user has not touched becomes the new one it shares
///   most photos with, if that is more than half of its own; else it goes.
/// - A project of the user only gains photos: new ones of the same shoot or
///   trip. That one is then not suggested beside it.
/// - A deleted project is not suggested again.
pub fn refresh_projects(photos: &[ProjectPhoto], stored: &[StoredProject]) -> Vec<Change> {
    let mut projects: Vec<Project> = stored.iter().map(Project::new).collect();
    projects.sort_by_key(|p| p.stored.id);
    // Photos that join a project of the user, or a deleted one.
    let mut joins: BTreeMap<i64, Vec<PhotoId>> = BTreeMap::new();
    let mut join = |project: &StoredProject, overlap: &Overlap| {
        if overlap.same {
            joins.entry(project.id).or_default().extend(&overlap.new);
        }
    };

    // Suggestions no project of the user stands for.
    let mut open: Vec<(Suggestion, Vec<Overlap>)> = Vec::new();
    for (suggestion, overlaps) in overlaps(photos, &projects) {
        let mut covered = false;
        for overlap in &overlaps {
            let project = projects[overlap.project].stored;
            if project.kept && !project.dismissed {
                covered |= overlap.same || overlap.within;
                join(project, overlap);
            }
        }
        if !covered {
            open.push((suggestion, overlaps));
        }
    }

    let followed = followed(&open, &projects);
    let mut changes = Vec::new();
    let mut created = Vec::new();
    for (s, (suggestion, overlaps)) in open.into_iter().enumerate() {
        if let Some(p) = followed.get(&s) {
            changes.push(projects[*p].become_suggestion(suggestion));
            continue;
        }
        let mut deleted = false;
        for overlap in &overlaps {
            let project = projects[overlap.project].stored;
            if project.dismissed {
                deleted |= overlap.same || overlap.mostly;
                join(project, overlap);
            }
        }
        if !deleted {
            created.push(Change::Create(suggestion.photos));
        }
    }
    changes.extend(joins.into_iter().map(|(id, add)| Change::Update {
        id,
        add,
        remove: Vec::new(),
    }));
    changes.retain(|change| match change {
        Change::Update { add, remove, .. } => !add.is_empty() || !remove.is_empty(),
        _ => true,
    });
    changes.extend(created);
    let kept: HashSet<usize> = followed.into_values().collect();
    let gone = projects.iter().enumerate();
    let gone = gone.filter(|(i, p)| p.untouched() && !kept.contains(i));
    changes.extend(gone.map(|(_, p)| Change::Forget(p.stored.id)));
    changes
}

/// Every suggestion of `photos`, with the projects it shares photos with.
fn overlaps(photos: &[ProjectPhoto], projects: &[Project]) -> Vec<(Suggestion, Vec<Overlap>)> {
    let imported: HashMap<PhotoId, i64> = photos.iter().map(|p| (p.id, p.imported)).collect();
    let mut holders: HashMap<PhotoId, Vec<usize>> = HashMap::new();
    for (i, project) in projects.iter().enumerate() {
        for photo in &project.known {
            holders.entry(*photo).or_default().push(i);
        }
    }
    suggest_projects(photos)
        .into_iter()
        .map(|suggestion| {
            let shared = suggestion.photos.iter().filter_map(|id| holders.get(id));
            let near: BTreeSet<usize> = shared.flatten().copied().collect();
            let overlaps = near
                .into_iter()
                .map(|i| Overlap::new(i, &projects[i], &suggestion, &imported))
                .collect();
            (suggestion, overlaps)
        })
        .collect()
}

/// Which untouched project (index) becomes which suggestion (index), one to
/// one: those that share most photos first, and more than half of the
/// project's.
fn followed(
    suggestions: &[(Suggestion, Vec<Overlap>)],
    projects: &[Project],
) -> BTreeMap<usize, usize> {
    // Projects are in the order of their ids: of equals, the older one.
    let mut pairs: Vec<(Reverse<usize>, usize, usize)> = Vec::new();
    for (s, (_, overlaps)) in suggestions.iter().enumerate() {
        for overlap in overlaps {
            let project = &projects[overlap.project];
            if project.untouched() && 2 * overlap.shared > project.known.len() {
                pairs.push((Reverse(overlap.shared), overlap.project, s));
            }
        }
    }
    pairs.sort_unstable();
    let mut followed = BTreeMap::new();
    let mut taken = HashSet::new();
    for (_, p, s) in pairs {
        if !followed.contains_key(&s) && taken.insert(p) {
            followed.insert(s, p);
        }
    }
    followed
}

/// A stored project, ready to be compared.
struct Project<'a> {
    stored: &'a StoredProject,
    /// Every photo it knows, also those taken out.
    known: HashSet<PhotoId>,
    /// The photos it was suggested for, or without any the ones it knows:
    /// what the user added to a suggestion does not blur what it is.
    core: HashSet<PhotoId>,
    guessed: bool,
}

impl<'a> Project<'a> {
    fn new(stored: &'a StoredProject) -> Self {
        let known: HashSet<PhotoId> = stored.photos.iter().map(|(id, _)| *id).collect();
        let guesses: HashSet<PhotoId> = stored
            .photos
            .iter()
            .filter(|(_, kind)| *kind == Membership::Guess)
            .map(|(id, _)| *id)
            .collect();
        let guessed = !guesses.is_empty();
        Self {
            stored,
            core: if guessed { guesses } else { known.clone() },
            known,
            guessed,
        }
    }

    /// A suggestion the user has neither kept nor deleted.
    fn untouched(&self) -> bool {
        !self.stored.kept && !self.stored.dismissed
    }

    /// Changes the project's photos to those of `suggestion`.
    fn become_suggestion(&self, suggestion: Suggestion) -> Change {
        let now: HashSet<PhotoId> = suggestion.photos.iter().copied().collect();
        let had = self.stored.photos.iter().map(|(id, _)| *id);
        let remove = had.filter(|id| !now.contains(id)).collect();
        let mut add = suggestion.photos;
        add.retain(|id| !self.known.contains(id));
        Change::Update {
            id: self.stored.id,
            add,
            remove,
        }
    }

    /// Whether a photo came into the library after the project was made.
    /// Times are whole seconds: within the same one, a suggestion had the
    /// photos it was made for, while the user chose among all there were.
    fn is_new(&self, imported: i64) -> bool {
        imported > self.stored.created || (self.guessed && imported == self.stored.created)
    }
}

/// How a suggestion relates to a stored project.
struct Overlap {
    /// Index of the project.
    project: usize,
    /// Photos of the suggestion the project knows.
    shared: usize,
    /// The suggestion is the project's shoot or trip: of the photos there
    /// were when it was made, the project knows most, and they are most of
    /// what it is.
    same: bool,
    /// The project knows (almost) every photo of the suggestion.
    within: bool,
    /// The project knows most photos of the suggestion.
    mostly: bool,
    /// Photos of the suggestion that came into the library later.
    new: Vec<PhotoId>,
}

impl Overlap {
    fn new(
        index: usize,
        project: &Project,
        suggestion: &Suggestion,
        imported: &HashMap<PhotoId, i64>,
    ) -> Self {
        let all = suggestion.photos.len();
        let count = |set: &HashSet<PhotoId>| {
            let photos = suggestion.photos.iter();
            photos.filter(|id| set.contains(id)).count()
        };
        let shared = count(&project.known);
        let new: Vec<PhotoId> = suggestion
            .photos
            .iter()
            .filter(|id| !project.known.contains(id))
            .filter(|id| imported.get(id).is_some_and(|t| project.is_new(*t)))
            .copied()
            .collect();
        Self {
            project: index,
            shared,
            same: 2 * shared > all - new.len() && 2 * count(&project.core) > project.core.len(),
            within: 10 * shared >= 9 * all,
            mostly: 2 * shared > all,
            new,
        }
    }
}

#[cfg(test)]
mod tests;
