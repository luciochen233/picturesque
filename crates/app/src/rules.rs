//! Which photos a rule matches (`settings::PhotoRule`,
//! `docs/features/ai.rst`).
//!
//! Every condition is one photo query over the whole library, so a rule
//! means what the library's filters mean; groups and rules are put together
//! from the sets of photos those return.

use std::collections::HashSet;

use picturesque_core::decision::Flag;
use picturesque_core::photo::PhotoId;

use crate::analysis::faces::FaceAnalyzer;
use crate::library::{NumberRange, PhotoQuery};
use crate::ports::catalog::{CatalogError, PhotoCatalog};
use crate::settings::{PhotoRule, RuleCondition, RuleFlag, RuleSetting};

/// Evaluates rules (validated ones) against the library as it is now. It
/// asks the catalog once per condition however many rules share it, so use
/// one for rules that belong together and a new one after a change.
pub struct RuleMatcher<'a> {
    catalog: &'a dyn PhotoCatalog,
    asked: Vec<(RuleCondition, HashSet<PhotoId>)>,
}

impl std::fmt::Debug for RuleMatcher<'_> {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("RuleMatcher").finish_non_exhaustive()
    }
}

impl<'a> RuleMatcher<'a> {
    pub fn new(catalog: &'a dyn PhotoCatalog) -> Self {
        Self {
            catalog,
            asked: Vec::new(),
        }
    }

    /// The photos `rule` matches, rejects included; `None` is every photo.
    pub fn photos(&mut self, rule: &PhotoRule) -> Result<Option<HashSet<PhotoId>>, CatalogError> {
        if rule.any.is_empty() {
            return Ok(None);
        }
        let mut any = HashSet::new();
        for group in &rule.any {
            let mut all: Option<HashSet<PhotoId>> = None;
            for condition in &group.all {
                let photos = self.condition(condition)?;
                let both = match all {
                    None => photos.clone(),
                    Some(mut all) => {
                        all.retain(|id| photos.contains(id));
                        all
                    }
                };
                let none_left = both.is_empty();
                all = Some(both);
                if none_left {
                    break;
                }
            }
            any.extend(all.into_iter().flatten());
        }
        Ok(Some(any))
    }

    fn condition(&mut self, wanted: &RuleCondition) -> Result<&HashSet<PhotoId>, CatalogError> {
        let at = match self.asked.iter().position(|(c, _)| c == wanted) {
            Some(at) => at,
            None => {
                let mut photos: HashSet<PhotoId> = self
                    .catalog
                    .matching_photos(&query(wanted))?
                    .into_iter()
                    .collect();
                // The filter counts no faces before the face models ran; a
                // rule waits until it knows.
                if let RuleCondition::Faces { min, .. } = wanted
                    && min.unwrap_or(0) == 0
                {
                    let analyzed = self.catalog.analyzed_photos(FaceAnalyzer::ID)?;
                    let analyzed: HashSet<PhotoId> = analyzed.into_iter().collect();
                    photos.retain(|id| analyzed.contains(id));
                }
                self.asked.push((wanted.clone(), photos));
                self.asked.len() - 1
            }
        };
        Ok(&self.asked[at].1)
    }
}

/// The library filter a condition stands for.
fn query(condition: &RuleCondition) -> PhotoQuery {
    let mut query = PhotoQuery::default();
    match condition {
        RuleCondition::Flag { flag } => match flag {
            RuleFlag::Picked => query.flags = Some(vec![Flag::Pick]),
            RuleFlag::AutoPicked => query.auto_picked = Some(true),
            RuleFlag::Unflagged => query.flags = Some(vec![Flag::Unflagged]),
        },
        RuleCondition::Rating { min } => query.min_rating = Some(*min),
        RuleCondition::Best => query.best_only = Some(true),
        RuleCondition::Format { format } => query.formats = Some(vec![*format]),
        RuleCondition::Camera { name } => query.camera_name = Some(name.clone()),
        RuleCondition::Lens { name } => query.lens_name = Some(name.clone()),
        RuleCondition::Setting { setting, min, max } => {
            let range = Some(NumberRange {
                min: *min,
                max: *max,
            });
            match setting {
                RuleSetting::Iso => query.iso = range,
                RuleSetting::Shutter => query.shutter = range,
                RuleSetting::Aperture => query.aperture = range,
                RuleSetting::FocalLength => query.focal_length = range,
            }
        }
        RuleCondition::Faces { min, max } => {
            query.faces = Some(NumberRange {
                min: min.map(f64::from),
                max: max.map(f64::from),
            });
        }
        RuleCondition::Project { id } => query.projects = Some(vec![*id]),
    }
    query
}
