//! Merging and splitting series by hand. A regrouped photo keeps its place
//! whatever the automatic grouping says (`docs/features/series.rst`,
//! ADR-0023).

use std::collections::{HashMap, HashSet};

use chrono::NaiveDateTime;
use picturesque_core::photo::PhotoId;
use picturesque_core::series::{SeriesEdit, SeriesInput, smart_cut};

use super::SeriesService;
use crate::analysis::clip::ClipAnalyzer;
use crate::analysis::similarity::SimilarityAnalyzer;
use crate::ports::catalog::CatalogError;

mod types;

pub use types::{
    AssignSeriesArgs, MergeSeriesArgs, RegroupError, RegroupResult, RegroupedSeries,
    SeriesAssignment, SplitSeriesArgs,
};

/// Largest series key JavaScript holds exactly.
const MAX_KEY: i64 = (1 << 53) - 1;

/// Every photo's capture time.
type Captured = HashMap<PhotoId, Option<NaiveDateTime>>;

/// Where photos were before a change, and where they are to go.
struct Change {
    captured: Captured,
    assigned: HashMap<PhotoId, i64>,
    to: Vec<(PhotoId, Option<i64>)>,
}

impl SeriesService {
    /// Makes one series of the series of all `ids`, and of those among
    /// them that are in none.
    pub fn merge(&self, ids: &[PhotoId]) -> Result<RegroupResult, RegroupError> {
        let mut newest = self.newest_key.lock().expect("series key lock");
        let captured = self.captured()?;
        if let Some(id) = ids.iter().find(|id| !captured.contains_key(id)) {
            return Err(RegroupError::NotFound(*id));
        }
        let mut members: HashSet<PhotoId> = HashSet::new();
        for id in ids {
            if !members.contains(id) {
                members.extend(self.members_of(*id)?.unwrap_or_else(|| vec![*id]));
            }
        }
        if members.len() < 2 {
            return Err(RegroupError::Invalid(
                "Select at least two photos or series to merge.".into(),
            ));
        }
        let assigned = self.assigned()?;
        let key = next_key(&mut newest, &assigned)?;
        self.apply(Change {
            to: members.into_iter().map(|id| (id, Some(key))).collect(),
            captured,
            assigned,
        })
    }

    /// Breaks the series of `id` in two: before the photo `before`, or
    /// where its photos differ most (`core::series::smart_cut`).
    pub fn split(
        &self,
        id: PhotoId,
        before: Option<PhotoId>,
    ) -> Result<RegroupResult, RegroupError> {
        let mut newest = self.newest_key.lock().expect("series key lock");
        let captured = self.captured()?;
        if !captured.contains_key(&id) {
            return Err(RegroupError::NotFound(id));
        }
        let mut members = self.members_of(id)?.unwrap_or_default();
        in_capture_order(&mut members, &captured);
        if members.len() < 2 {
            return Err(RegroupError::Invalid(
                "There is nothing to split: this photo is alone.".into(),
            ));
        }
        let cut = match before {
            Some(first) => match members.iter().position(|m| *m == first) {
                None => {
                    return Err(RegroupError::Invalid(format!(
                        "Photo {} is not in the series to split.",
                        first.0
                    )));
                }
                Some(0) => {
                    return Err(RegroupError::Invalid(
                        "The series already starts with this photo.".into(),
                    ));
                }
                Some(cut) => cut,
            },
            None => self.smart_cut(&members, &captured)?,
        };
        let assigned = self.assigned()?;
        let keys = [
            next_key(&mut newest, &assigned)?,
            next_key(&mut newest, &assigned)?,
        ];
        self.apply(Change {
            to: members
                .iter()
                .enumerate()
                .map(|(i, id)| (*id, Some(keys[usize::from(i >= cut)])))
                .collect(),
            captured,
            assigned,
        })
    }

    /// Returns the hand-made series of `id` to the automatic grouping
    /// (nothing changes for an automatic one).
    pub fn reset(&self, id: PhotoId) -> Result<RegroupResult, RegroupError> {
        let _newest = self.newest_key.lock().expect("series key lock");
        let captured = self.captured()?;
        if !captured.contains_key(&id) {
            return Err(RegroupError::NotFound(id));
        }
        let assigned = self.assigned()?;
        let Some(key) = assigned.get(&id) else {
            return Ok(RegroupResult {
                series: self.regrouped(&[id], &captured)?,
                before: Vec::new(),
                after: Vec::new(),
            });
        };
        let to = assigned
            .iter()
            .filter(|(_, k)| *k == key)
            .map(|(id, _)| (*id, None))
            .collect();
        self.apply(Change {
            captured,
            assigned,
            to,
        })
    }

    /// Puts photos exactly where `changes` says. Photos that are gone are
    /// left out, so undo still works after deleting some.
    pub fn assign(&self, changes: &[SeriesAssignment]) -> Result<RegroupResult, RegroupError> {
        let mut newest = self.newest_key.lock().expect("series key lock");
        let captured = self.captured()?;
        if let Some(bad) = changes
            .iter()
            .filter_map(|c| c.group)
            .find(|g| !(1..=MAX_KEY).contains(g))
        {
            return Err(RegroupError::Invalid(format!(
                "`group` must be a positive number, got {bad}."
            )));
        }
        // The last entry of a photo counts.
        let to: HashMap<PhotoId, Option<i64>> = changes
            .iter()
            .map(|c| (PhotoId(c.photo_id), c.group))
            .filter(|(id, _)| captured.contains_key(id))
            .collect();
        if let (true, Some(first)) = (to.is_empty(), changes.first()) {
            return Err(RegroupError::NotFound(PhotoId(first.photo_id)));
        }
        *newest = to.values().flatten().copied().fold(*newest, i64::max);
        let assigned = self.assigned()?;
        self.apply(Change {
            to: to.into_iter().collect(),
            captured,
            assigned,
        })
    }

    /// Applies a group-level correction where a series made by hand is
    /// involved, which per-photo corrections do not reach: `Split` breaks
    /// the photo's series before it, `Join` merges the series on both sides
    /// of the boundary before it. `false` when only automatic series are
    /// involved.
    pub(super) fn edit_manual(&self, id: PhotoId, edit: SeriesEdit) -> Result<bool, RegroupError> {
        let assigned = self.assigned()?;
        if assigned.is_empty() {
            return Ok(false);
        }
        let captured = self.captured()?;
        let mut members = self.members_of(id)?.unwrap_or_else(|| vec![id]);
        in_capture_order(&mut members, &captured);
        let starts_its_series = members.first() == Some(&id);
        match edit {
            SeriesEdit::Split => {
                if !assigned.contains_key(&id) {
                    return Ok(false);
                }
                if !starts_its_series {
                    self.split(id, Some(id))?;
                }
                Ok(true)
            }
            SeriesEdit::Join => {
                let order = |id: &PhotoId| captured.get(id).copied().flatten().map(|t| (t, *id));
                let previous = order(&id).and_then(|me| {
                    captured
                        .keys()
                        .filter_map(order)
                        .filter(|other| *other < me)
                        .max()
                });
                let Some((_, previous)) = previous else {
                    return Ok(assigned.contains_key(&id));
                };
                if !assigned.contains_key(&id) && !assigned.contains_key(&previous) {
                    return Ok(false);
                }
                if members.contains(&previous) {
                    return Ok(true);
                }
                if starts_its_series {
                    self.merge(&[previous, id])?;
                } else {
                    // Taken between the photos of another series: only this
                    // photo moves there.
                    let target = self.members_of(previous)?.unwrap_or_else(|| vec![previous]);
                    let mut newest = self.newest_key.lock().expect("series key lock");
                    let key = next_key(&mut newest, &assigned)?;
                    self.apply(Change {
                        to: target
                            .into_iter()
                            .chain([id])
                            .map(|p| (p, Some(key)))
                            .collect(),
                        captured,
                        assigned,
                    })?;
                }
                Ok(true)
            }
        }
    }

    /// Whether the user put this photo into a series (or on its own).
    pub(super) fn is_assigned(&self, id: PhotoId) -> Result<bool, CatalogError> {
        Ok(self
            .catalog
            .series_assignments()?
            .iter()
            .any(|(p, _)| *p == id))
    }

    fn captured(&self) -> Result<Captured, CatalogError> {
        Ok(self.catalog.capture_times()?.into_iter().collect())
    }

    fn assigned(&self) -> Result<HashMap<PhotoId, i64>, CatalogError> {
        Ok(self.catalog.series_assignments()?.into_iter().collect())
    }

    /// All photos of a photo's series; `None` when it is in none.
    fn members_of(&self, id: PhotoId) -> Result<Option<Vec<PhotoId>>, CatalogError> {
        Ok(self.catalog.series_of(id)?.map(|s| s.group_members))
    }

    fn smart_cut(&self, members: &[PhotoId], captured: &Captured) -> Result<usize, CatalogError> {
        let wanted: HashSet<PhotoId> = members.iter().copied().collect();
        let signatures: HashMap<PhotoId, _> = self
            .catalog
            .analysis_results(SimilarityAnalyzer::ID)?
            .into_iter()
            .filter(|(id, _)| wanted.contains(id))
            .filter_map(|(id, r)| Some((id, SimilarityAnalyzer::signature(&r)?)))
            .collect();
        let embeddings: HashMap<PhotoId, _> = self
            .catalog
            .analysis_results(ClipAnalyzer::ID)?
            .into_iter()
            .filter(|(id, _)| wanted.contains(id))
            .filter_map(|(id, r)| Some((id, ClipAnalyzer::embedding(&r)?)))
            .collect();
        let inputs: Vec<SeriesInput> = members
            .iter()
            .map(|id| SeriesInput {
                id: *id,
                captured: captured.get(id).copied().flatten(),
                signature: signatures.get(id).copied(),
                embedding: embeddings.get(id),
            })
            .collect();
        Ok(smart_cut(&inputs).unwrap_or(1))
    }

    /// Stores a change, regroups and tells what came of it.
    fn apply(&self, change: Change) -> Result<RegroupResult, RegroupError> {
        let Change {
            captured,
            assigned,
            to,
        } = change;
        let mut ids: Vec<PhotoId> = to.iter().map(|(id, _)| *id).collect();
        in_capture_order(&mut ids, &captured);
        if !to.is_empty() {
            self.catalog.assign_series(&to)?;
            self.recompute()?;
        }
        let after: HashMap<PhotoId, Option<i64>> = to.into_iter().collect();
        let place = |id: &PhotoId, group| SeriesAssignment {
            photo_id: id.0,
            group,
        };
        Ok(RegroupResult {
            before: ids
                .iter()
                .map(|id| place(id, assigned.get(id).copied()))
                .collect(),
            after: ids.iter().map(|id| place(id, after[id])).collect(),
            series: self.regrouped(&ids, &captured)?,
        })
    }

    /// The series `ids` (in capture order) are in now.
    fn regrouped(
        &self,
        ids: &[PhotoId],
        captured: &Captured,
    ) -> Result<Vec<RegroupedSeries>, CatalogError> {
        let mut seen: HashSet<PhotoId> = HashSet::new();
        let mut out = Vec::new();
        for id in ids {
            if !seen.insert(*id) {
                continue;
            }
            out.push(match self.catalog.series_of(*id)? {
                Some(s) => {
                    let mut members = s.group_members;
                    in_capture_order(&mut members, captured);
                    seen.extend(&members);
                    RegroupedSeries {
                        series_id: Some(s.group.0),
                        photo_ids: members.iter().map(|m| m.0).collect(),
                        best_photo_id: Some(s.best.0),
                        likeliness: s.likeliness,
                    }
                }
                None => RegroupedSeries {
                    series_id: None,
                    photo_ids: vec![id.0],
                    best_photo_id: None,
                    likeliness: None,
                },
            });
        }
        Ok(out)
    }
}

/// A key no series has or had while the app runs, so an old undo step
/// never lands in another series.
fn next_key(newest: &mut i64, assigned: &HashMap<PhotoId, i64>) -> Result<i64, RegroupError> {
    let highest = assigned.values().copied().fold(*newest, i64::max);
    if highest >= MAX_KEY {
        return Err(RegroupError::Invalid(
            "There are too many hand-made series.".into(),
        ));
    }
    *newest = highest + 1;
    Ok(*newest)
}

/// Undated photos come last.
fn in_capture_order(ids: &mut [PhotoId], captured: &Captured) {
    ids.sort_by_key(|id| {
        let time = captured.get(id).copied().flatten();
        (time.is_none(), time, *id)
    });
}
