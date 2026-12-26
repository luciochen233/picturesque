//! Library insights: what all stored critiques say together, recent work
//! counting more (`docs/features/insights.rst`). The arithmetic is
//! `core::insights`; this maps stored critiques in and the result out.

use std::collections::{BTreeMap, HashMap};

use picturesque_core::insights::{
    self, HALF_LIFE_DAYS, MIN_CRITIQUES, Sample, extremes, summarize,
};
use picturesque_core::photo::{Photo, PhotoId};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use ts_rs::TS;

use crate::critic::prompt::Issue;
use crate::critic::{stored_as, stored_summary};
use crate::settings::CriticPreset;

mod advice;
use crate::ports::catalog::{CatalogError, PhotoCatalog};
pub use advice::Advice;

/// The middle of the rating scale.
const MIDDLE: f32 = 5.0;

/// What the critiques of the library say (`library_insights`).
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct LibraryInsights {
    /// The style of critique these are about.
    pub style: CriticPreset,
    /// Every style with stored critiques, and how many.
    pub styles: Vec<StyleCount>,
    /// The highest rated photos, best first, and the lowest rated, worst
    /// first; no photo is in both.
    pub highest: Vec<RatedPhoto>,
    pub lowest: Vec<RatedPhoto>,
    /// Stored critiques, whether current or outdated, rejects included.
    pub critiques: u32,
    /// Of those, the ones that name problem categories (made by prompt
    /// version 4 or later).
    pub with_issues: u32,
    /// Fewest critiques for steady insights.
    pub min_critiques: u32,
    /// A critique's weight halves every this many days of age.
    pub half_life_days: f32,
    /// The newest capture date among critiqued photos (`YYYY-MM-DD`); ages
    /// are measured to it.
    pub as_of: Option<String>,
    pub mean_rating: Option<f32>,
    /// The mean rating with recent critiques counting more.
    pub weighted_rating: Option<f32>,
    /// Most often flagged first.
    pub issues: Vec<IssueInsight>,
    /// Oldest quarter first.
    pub trend: Vec<TrendBucket>,
    /// Rating points per year, once there are three quarters.
    pub trend_slope: Option<f32>,
    pub habits: Vec<SettingHabit>,
    /// What to work on, from the recurring problems and the settings they
    /// happen at; the most frequent first.
    pub advice: Vec<Advice>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub struct StyleCount {
    pub style: CriticPreset,
    pub critiques: u32,
}

/// A photo with what its critique says in short.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct RatedPhoto {
    #[ts(type = "number")]
    pub photo_id: i64,
    pub rating: f32,
    pub summary: String,
}

/// Arguments of `library_insights`.
#[derive(Debug, Clone, Copy, Default, Deserialize, TS)]
#[serde(default, deny_unknown_fields)]
#[ts(export)]
pub struct InsightsArgs {
    /// The main style (`critic.preset`) when absent.
    #[ts(optional)]
    pub style: Option<CriticPreset>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct IssueInsight {
    pub issue: Issue,
    pub count: u32,
    /// Of the critiques with problem categories, 0–1.
    pub share: f32,
    /// Like `share`, recent critiques counting more.
    pub weighted_share: f32,
    /// Photo ids, the clearest examples first.
    #[ts(type = "number[]")]
    pub examples: Vec<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct TrendBucket {
    /// For example `2026-Q3`.
    pub quarter: String,
    pub critiques: u32,
    pub mean_rating: f32,
}

/// A camera setting.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum InsightSetting {
    Iso,
    Shutter,
    Aperture,
    FocalLength,
}

/// A problem that happens unusually often at one camera setting.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct SettingHabit {
    pub issue: Issue,
    pub setting: InsightSetting,
    /// The range, for example `ISO above 3200`.
    pub label: String,
    pub critiques: u32,
    /// Share flagged within the range, 0–1.
    pub share: f32,
    /// Share flagged among all photos with this setting, 0–1.
    pub baseline: f32,
    /// `share / baseline`.
    pub lift: f32,
}

impl From<insights::Setting> for InsightSetting {
    fn from(s: insights::Setting) -> Self {
        match s {
            insights::Setting::Iso => Self::Iso,
            insights::Setting::Shutter => Self::Shutter,
            insights::Setting::Aperture => Self::Aperture,
            insights::Setting::FocalLength => Self::FocalLength,
        }
    }
}

/// The rating of a stored critique, if it has one.
fn rating(stored: &Value) -> Option<f32> {
    stored["critique"]["rating"].as_f64().map(|r| r as f32)
}

/// The stored critique of a photo as a sample; `None` without a rating.
fn sample(style: CriticPreset, stored: &Value, photo: &Photo) -> Option<Sample<Issue>> {
    // Critiques from before prompt version 4 have no `issues` key. How much
    // a photo is worth keeping is no problem of the photo.
    let named = match style {
        CriticPreset::Backup => None,
        _ => stored["critique"]["issues"].as_array(),
    };
    let issues = named.map(|values| {
        let mut issues: Vec<Issue> = Vec::new();
        for issue in values
            .iter()
            .filter_map(|v| serde_json::from_value(v.clone()).ok())
        {
            if !issues.contains(&issue) {
                issues.push(issue);
            }
        }
        issues
    });
    Some(Sample {
        id: photo.id,
        rating: rating(stored)?,
        issues,
        captured: photo.metadata.captured_at.map(|t| t.local),
        exposure: photo.metadata.exposure,
    })
}

/// The critiques stored in one style, of photos that still exist.
fn stored(
    catalog: &dyn PhotoCatalog,
    style: CriticPreset,
    photos: &HashMap<PhotoId, Photo>,
) -> Result<BTreeMap<PhotoId, Value>, CatalogError> {
    let mut critiques: BTreeMap<_, _> = catalog
        .analysis_results(stored_as(style))?
        .into_iter()
        .collect();
    critiques.retain(|id, stored| photos.contains_key(id) && rating(stored).is_some());
    Ok(critiques)
}

/// The highest and the lowest rated photos. What a backup critique rates
/// low is a photo that could go, so there the two also keep to their half
/// of the scale: the least of many photos worth keeping is still worth it.
fn rated(
    style: CriticPreset,
    samples: &[Sample<Issue>],
    critiques: &BTreeMap<PhotoId, Value>,
    language: &str,
) -> (Vec<RatedPhoto>, Vec<RatedPhoto>) {
    let (mut highest, mut lowest) = extremes(samples);
    if style == CriticPreset::Backup {
        highest.retain(|s| s.rating >= MIDDLE);
        lowest.retain(|s| s.rating < MIDDLE);
    }
    let with_summary = |found: Vec<&Sample<Issue>>| {
        found
            .into_iter()
            .map(|s| RatedPhoto {
                photo_id: s.id.0,
                rating: s.rating,
                summary: critiques
                    .get(&s.id)
                    .and_then(|stored| stored_summary(stored, language))
                    .unwrap_or_default()
                    .to_owned(),
            })
            .collect()
    };
    (with_summary(highest), with_summary(lowest))
}

/// The insights of every stored critique in one style. It works whether or
/// not critiques are switched on: the stored ones stay readable.
pub fn library_insights(
    catalog: &dyn PhotoCatalog,
    style: CriticPreset,
    language: &str,
) -> Result<LibraryInsights, CatalogError> {
    let photos: HashMap<_, _> = catalog
        .all_photos()?
        .into_iter()
        .map(|p| (p.id, p))
        .collect();
    let mut styles = Vec::new();
    let mut critiques = BTreeMap::new();
    for each in CriticPreset::ALL {
        let found = stored(catalog, each, &photos)?;
        if !found.is_empty() {
            styles.push(StyleCount {
                style: each,
                critiques: found.len() as u32,
            });
        }
        if each == style {
            critiques = found;
        }
    }
    let samples: Vec<Sample<Issue>> = critiques
        .iter()
        .filter_map(|(id, stored)| sample(style, stored, photos.get(id)?))
        .collect();
    let (highest, lowest) = rated(style, &samples, &critiques, language);
    // Ages are measured to the newest capture; without any, no photo has an
    // age, so the date used does not matter.
    let now = samples
        .iter()
        .filter_map(|s| s.captured)
        .max()
        .unwrap_or_default();
    let result = summarize(&samples, now, HALF_LIFE_DAYS);
    let issues: Vec<IssueInsight> = result
        .issues
        .into_iter()
        .map(|s| IssueInsight {
            issue: s.issue,
            count: s.count as u32,
            share: s.share,
            weighted_share: s.weighted_share,
            examples: s.examples.into_iter().map(|id| id.0).collect(),
        })
        .collect();
    let habits: Vec<SettingHabit> = result
        .habits
        .into_iter()
        .map(|h| SettingHabit {
            issue: h.issue,
            setting: h.setting.into(),
            label: h.label.to_string(),
            critiques: h.critiques as u32,
            share: h.share,
            baseline: h.baseline,
            lift: h.lift,
        })
        .collect();
    Ok(LibraryInsights {
        style,
        styles,
        highest,
        lowest,
        critiques: result.critiques as u32,
        with_issues: result.with_issues as u32,
        min_critiques: MIN_CRITIQUES as u32,
        half_life_days: HALF_LIFE_DAYS as f32,
        as_of: samples
            .iter()
            .any(|s| s.captured.is_some())
            .then(|| now.format("%Y-%m-%d").to_string()),
        mean_rating: result.mean_rating,
        weighted_rating: result.weighted_rating,
        advice: advice::advise(&issues, &habits),
        issues,
        trend: result
            .trend
            .into_iter()
            .map(|q| TrendBucket {
                quarter: format!("{}-Q{}", q.year, q.quarter),
                critiques: q.critiques as u32,
                mean_rating: q.mean_rating,
            })
            .collect(),
        trend_slope: result.trend_slope,
        habits,
    })
}

#[cfg(test)]
mod tests;
