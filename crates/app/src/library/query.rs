//! Which photos to list, and in which order.

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::{CameraKey, SuggestedReject};
use crate::settings::FileFormat;

/// Order of query results. Undated photos always come last.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum PhotoSort {
    /// Newest capture first.
    #[default]
    CapturedDesc,
    CapturedAsc,
    /// Most recently imported first.
    ImportedDesc,
    /// Highest technical quality (`overall` score) first; photos not
    /// analyzed yet last.
    QualityDesc,
}

/// Numbers from `min` to `max`, both included; a missing end is open.
#[derive(Debug, Clone, Copy, Default, PartialEq, Deserialize, TS)]
#[serde(default, deny_unknown_fields)]
#[ts(export)]
pub struct NumberRange {
    #[ts(optional)]
    pub min: Option<f64>,
    #[ts(optional)]
    pub max: Option<f64>,
}

/// Photos by the series (time group) they are in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum SeriesFilter {
    /// In a series.
    InSeries,
    /// In no series.
    Single,
    /// In a series with a photo that is neither picked nor rejected
    /// (auto-picked photos are undecided).
    Undecided,
    /// In a series whose photos are all picked or rejected.
    Decided,
}

/// Which photos to list. Every filter is optional; filters combine with AND.
#[derive(Debug, Clone, Default, PartialEq, Deserialize, TS)]
#[serde(default, deny_unknown_fields)]
#[ts(export)]
pub struct PhotoQuery {
    /// First day included, `YYYY-MM-DD` (`PhotoSummary::day`).
    #[ts(optional)]
    pub from: Option<String>,
    /// Last day included, `YYYY-MM-DD`.
    #[ts(optional)]
    pub to: Option<String>,
    /// ISO country code, for example `PT`.
    #[ts(optional)]
    pub country_code: Option<String>,
    #[ts(optional)]
    pub city: Option<String>,
    #[ts(optional)]
    pub camera: Option<CameraKey>,
    #[ts(optional)]
    pub lens: Option<String>,
    /// Photos whose camera's displayed name contains this text, whatever
    /// its case, spaces, `-` and `_`; its numbers must be whole (`z5` is
    /// not a Z 50; `core::names`).
    #[ts(optional)]
    pub camera_name: Option<String>,
    /// The same for the lens.
    #[ts(optional)]
    pub lens_name: Option<String>,
    /// Photos with a file of any of these formats.
    #[ts(optional)]
    pub formats: Option<Vec<FileFormat>>,
    /// Photos with any of these flags.
    #[ts(optional, type = "Array<\"unflagged\" | \"pick\" | \"reject\">")]
    pub flags: Option<Vec<picturesque_core::decision::Flag>>,
    #[ts(optional)]
    pub min_rating: Option<u8>,
    #[ts(optional)]
    pub sort: Option<PhotoSort>,
    /// From a previous page's `next_cursor`.
    #[ts(optional)]
    pub cursor: Option<String>,
    /// Page size, 1–1000 (default 200).
    #[ts(optional)]
    pub limit: Option<u32>,
    /// Show one photo per series: the best one that matches the filters.
    #[ts(optional)]
    pub collapse_series: Option<bool>,
    /// Series (by id) shown whole although `collapse_series` is set.
    #[ts(optional, type = "number[]")]
    pub expanded_series: Option<Vec<i64>>,
    /// Minimum technical scores, 0–1 (`docs/reference/quality-scores.rst`).
    /// Photos not analyzed yet never match a threshold.
    #[ts(optional)]
    pub min_sharpness: Option<f32>,
    #[ts(optional)]
    pub min_exposure: Option<f32>,
    #[ts(optional)]
    pub min_noise: Option<f32>,
    /// Hide photos that are in a series but not its best photo.
    #[ts(optional)]
    pub best_only: Option<bool>,
    /// Minimum aesthetic score, 0–1; photos not analyzed by the CLIP model
    /// never match.
    #[ts(optional)]
    pub min_aesthetic: Option<f32>,
    /// Minimum critique score, 0–1 (the critic's rating as a percentile of
    /// the library's critiques); photos without a critique never match.
    #[ts(optional)]
    pub min_critique: Option<f32>,
    /// Hide photos where someone important has closed eyes.
    #[ts(optional)]
    pub hide_closed_eyes: Option<bool>,
    /// `true`: only photos with faces; `false`: only photos without (or
    /// not yet analyzed by the face models).
    #[ts(optional)]
    pub people: Option<bool>,
    /// Only photos showing this person (`people`).
    #[ts(optional, type = "number")]
    pub person: Option<i64>,
    /// Only these photos (at most 1000).
    #[ts(optional, type = "number[]")]
    pub photo_ids: Option<Vec<i64>>,
    /// `true`: auto-picked photos (suggested keepers without a flag of
    /// their own). Together with `flags`, photos matching either.
    #[ts(optional)]
    pub auto_picked: Option<bool>,
    /// `true`: every photo at its own capture time within its day, instead
    /// of together with its series. For the sorts by capture time; no
    /// effect on the others.
    #[ts(optional)]
    pub flat: Option<bool>,
    /// Only photos that are in every one of these projects (`projects`).
    #[ts(optional, type = "number[]")]
    pub projects: Option<Vec<i64>>,
    /// `true`: only photos in no project, suggested ones included.
    #[ts(optional)]
    pub no_project: Option<bool>,
    /// Photos suggested for rejection for any of these reasons. Together
    /// with `flags` and `auto_picked`, photos matching any of them.
    #[ts(optional)]
    pub suggested_rejects: Option<Vec<SuggestedReject>>,
    #[ts(optional)]
    pub series: Option<SeriesFilter>,
    /// How many faces the photo has (0 also before the face models ran).
    #[ts(optional)]
    pub faces: Option<NumberRange>,
    /// Shooting settings; a photo that does not say its setting never
    /// matches. Values a camera rounds in another way than usual (1/64 s
    /// for 1/60 s) count as the usual ones.
    #[ts(optional)]
    pub iso: Option<NumberRange>,
    /// Exposure time in seconds.
    #[ts(optional)]
    pub shutter: Option<NumberRange>,
    /// The f-number.
    #[ts(optional)]
    pub aperture: Option<NumberRange>,
    /// Focal length in millimetres, as the lens says it.
    #[ts(optional)]
    pub focal_length: Option<NumberRange>,
}

pub const DEFAULT_PAGE: u32 = 200;
pub const MAX_PAGE: u32 = 1000;

impl PhotoQuery {
    /// Validates dates, rating and page size; the message is for users.
    pub fn validate(&self) -> Result<(), String> {
        for (name, value) in [("from", &self.from), ("to", &self.to)] {
            if let Some(v) = value
                && chrono::NaiveDate::parse_from_str(v, "%Y-%m-%d").is_err()
            {
                return Err(format!(
                    "`{name}` must be a date like 2026-10-12, got `{v}`."
                ));
            }
        }
        if self.min_rating.is_some_and(|r| r > 5) {
            return Err("`min_rating` must be 0-5.".into());
        }
        if self.limit.is_some_and(|l| l == 0 || l > MAX_PAGE) {
            return Err(format!("`limit` must be 1-{MAX_PAGE}."));
        }
        for (name, value) in [
            ("min_sharpness", self.min_sharpness),
            ("min_exposure", self.min_exposure),
            ("min_noise", self.min_noise),
            ("min_aesthetic", self.min_aesthetic),
            ("min_critique", self.min_critique),
        ] {
            if value.is_some_and(|v| !(0.0..=1.0).contains(&v)) {
                return Err(format!("`{name}` must be between 0 and 1."));
            }
        }
        for (name, range) in [
            ("faces", self.faces),
            ("iso", self.iso),
            ("shutter", self.shutter),
            ("aperture", self.aperture),
            ("focal_length", self.focal_length),
        ] {
            let ends = range.into_iter().flat_map(|r| [r.min, r.max]).flatten();
            if ends.into_iter().any(|v| !v.is_finite() || v < 0.0) {
                return Err(format!("`{name}` must be a range of numbers from 0."));
            }
        }
        if self
            .photo_ids
            .as_ref()
            .is_some_and(|ids| ids.len() > MAX_PAGE as usize)
        {
            return Err(format!("`photo_ids` may list at most {MAX_PAGE} photos."));
        }
        Ok(())
    }

    pub fn page_size(&self) -> u32 {
        self.limit.unwrap_or(DEFAULT_PAGE)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_dates_rating_and_limit() {
        assert!(PhotoQuery::default().validate().is_ok());
        let q = |f: fn(&mut PhotoQuery)| {
            let mut q = PhotoQuery::default();
            f(&mut q);
            q.validate()
        };
        assert!(
            q(|q| q.from = Some("2026-13-01".into()))
                .unwrap_err()
                .contains("from")
        );
        assert!(
            q(|q| q.to = Some("yesterday".into()))
                .unwrap_err()
                .contains("to")
        );
        assert!(q(|q| q.min_rating = Some(6)).is_err());
        assert!(q(|q| q.limit = Some(0)).is_err());
        assert!(q(|q| q.limit = Some(1001)).is_err());
        assert!(q(|q| q.limit = Some(1000)).is_ok());
        assert!(q(|q| q.photo_ids = Some(vec![1; 1001])).is_err());
        assert!(q(|q| q.photo_ids = Some(vec![1; 1000])).is_ok());
        assert!(q(|q| q.min_sharpness = Some(1.5)).is_err());
        assert!(q(|q| q.min_noise = Some(f32::NAN)).is_err());
        assert!(q(|q| q.min_critique = Some(1.5)).is_err());
        assert!(q(|q| q.min_critique = Some(0.5)).is_ok());
        assert!(q(|q| q.min_exposure = Some(0.0)).is_ok());
    }

    #[test]
    fn ranges_are_of_numbers_from_zero_with_open_ends() {
        let range = |min, max| Some(NumberRange { min, max });
        let ok = |q: PhotoQuery| q.validate().is_ok();
        let iso = |iso| PhotoQuery {
            iso,
            ..Default::default()
        };
        assert!(ok(iso(range(Some(100.0), Some(800.0)))));
        assert!(ok(iso(range(None, Some(800.0)))));
        assert!(ok(iso(range(None, None))));
        assert!(!ok(iso(range(Some(-1.0), None))));
        assert!(!ok(iso(range(None, Some(f64::NAN)))));
        let message = PhotoQuery {
            focal_length: range(Some(f64::INFINITY), None),
            ..Default::default()
        }
        .validate()
        .unwrap_err();
        assert!(message.contains("focal_length"), "{message}");
    }

    #[test]
    fn rejects_unknown_query_fields() {
        assert!(serde_json::from_str::<PhotoQuery>(r#"{"colour":"red"}"#).is_err());
        let q: PhotoQuery = serde_json::from_str(
            r#"{"flags":["pick"],"camera":{"make":"Canon","model":"EOS R5"}}"#,
        )
        .unwrap();
        assert_eq!(q.flags.unwrap(), [picturesque_core::decision::Flag::Pick]);
        let q: PhotoQuery = serde_json::from_str(
            r#"{"series":"undecided","suggested_rejects":["blurred"],"shutter":{"max":0.004}}"#,
        )
        .unwrap();
        assert_eq!(q.series, Some(SeriesFilter::Undecided));
        assert_eq!(q.suggested_rejects.unwrap(), [SuggestedReject::Blurred]);
        assert_eq!(q.shutter.unwrap().max, Some(0.004));
    }
}
