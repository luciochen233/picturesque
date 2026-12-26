//! A critique as the API returns it.

use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

use super::prompt::{Critique, Fixable, Issue, rubric_key};
use super::{CritiqueService, ENGLISH, stored_as, translation};
use crate::settings::{CriticPreset, CriticSettings};

/// A critique, as `get_critiques` and `critique_photo` return it.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export)]
pub struct CritiqueView {
    pub style: CriticPreset,
    /// The model that wrote it.
    pub model: String,
    /// The language of the texts below, by BCP 47 code: English unless the
    /// critique was translated into the language in use.
    pub language: String,
    /// 1–10; from 0 in the `backup` style.
    pub rating: f32,
    /// The rating as 0–1.
    pub score: f32,
    pub summary: String,
    pub strengths: Vec<String>,
    pub weaknesses: Vec<String>,
    /// The kinds of the weaknesses; empty in critiques before prompt
    /// version 4.
    pub issues: Vec<Issue>,
    /// The rating after the best editing of a RAW file, 1–10; `None` in
    /// older critiques.
    pub potential: Option<f32>,
    /// Whether editing would fix the flaws; `None` in older critiques.
    /// Advisory only.
    pub fixable: Option<Fixable>,
    /// What to change when editing the photo.
    pub fix_steps: Vec<String>,
    /// How to make the photo itself better.
    pub improvements: Vec<String>,
    /// Camera settings and technique for the next shot.
    pub camera_tips: Vec<String>,
    /// Written by another model or rubric than the current settings; shown,
    /// but `critique_photo` makes a new one.
    pub outdated: bool,
}

/// The critique in `style` among a photo's analysis results, as stored.
fn find(results: &[(String, u32, Value)], style: CriticPreset) -> Option<&Value> {
    let key = stored_as(style);
    results
        .iter()
        .find(|(name, version, _)| *name == key.name && *version == key.version)
        .map(|(_, _, stored)| stored)
}

/// Whether another model or rubric than `settings` say wrote it.
fn is_outdated(stored: &Value, style: CriticPreset, settings: &CriticSettings) -> bool {
    stored["model"] != CritiqueService::model_name(settings)
        || stored["rubric"] != rubric_key(style, settings.rubric()).as_str()
}

/// The stored critique in `style`, unless it is outdated.
pub(super) fn current<'a>(
    results: &'a [(String, u32, Value)],
    style: CriticPreset,
    settings: &CriticSettings,
) -> Option<&'a Value> {
    find(results, style).filter(|stored| !is_outdated(stored, style, settings))
}

impl CritiqueView {
    /// The critique in `style` among a photo's analysis results, outdated
    /// when written otherwise than `settings` say; in `language` if it was
    /// translated into it.
    pub(super) fn stored(
        results: &[(String, u32, Value)],
        style: CriticPreset,
        settings: &CriticSettings,
        language: &str,
    ) -> Option<Self> {
        Self::of(find(results, style)?, style, settings, language)
    }

    /// The same of a critique at hand.
    pub(super) fn of(
        stored: &Value,
        style: CriticPreset,
        settings: &CriticSettings,
        language: &str,
    ) -> Option<Self> {
        let model = stored["model"]
            .as_str()
            .unwrap_or(CritiqueService::model_name(settings));
        let english: Critique = serde_json::from_value(stored["critique"].clone()).ok()?;
        let (critique, language) = match translation::stored(stored, language) {
            Some(texts) => (texts.put_into(english), language),
            None => (english, ENGLISH),
        };
        Some(Self {
            outdated: is_outdated(stored, style, settings),
            ..Self::new(style, model, language, critique)
        })
    }

    pub(super) fn new(style: CriticPreset, model: &str, language: &str, c: Critique) -> Self {
        let lowest = style.lowest();
        Self {
            style,
            outdated: false,
            model: model.to_owned(),
            language: language.to_owned(),
            score: (c.rating - lowest) / (10.0 - lowest),
            rating: c.rating,
            summary: c.summary,
            strengths: c.strengths,
            weaknesses: c.weaknesses,
            issues: c.issues,
            potential: c.potential.map(|p| p.max(c.rating)),
            fixable: c.fixable,
            fix_steps: c.fix_steps,
            improvements: c.improvements,
            camera_tips: c.camera_tips,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn potential_is_never_below_the_rating() {
        let cases = [
            (Some(4.0), 6.0, Some(6.0)),
            (Some(8.0), 6.0, Some(8.0)),
            (None, 6.0, None),
        ];
        for (potential, rating, want) in cases {
            let c: Critique = serde_json::from_value(serde_json::json!({
                "summary": "s", "rating": rating, "potential": potential }))
            .unwrap();
            assert_eq!(
                CritiqueView::new(CriticPreset::Professional, "m", "en", c).potential,
                want
            );
        }
    }
}
