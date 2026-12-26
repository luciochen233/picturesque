//! Rules that say which photos something is for (`docs/features/ai.rst`),
//! for example "picked, or taken with an iPhone at 50 mm or wider".

use picturesque_core::media::MediaFormat;
use picturesque_core::names::is_searchable;
use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Photos that meet every condition of at least one group. Without groups:
/// every photo.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct PhotoRule {
    pub any: Vec<RuleGroup>,
}

/// Conditions that must all be met.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[serde(deny_unknown_fields)]
#[ts(export)]
pub struct RuleGroup {
    pub all: Vec<RuleCondition>,
}

/// One thing a photo must be. A photo that does not say (no camera in the
/// file, not analyzed yet) does not meet it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
#[ts(export)]
pub enum RuleCondition {
    Flag {
        flag: RuleFlag,
    },
    /// At least this many stars, 1–5.
    Rating {
        min: u8,
    },
    /// The best photo of its series, or in no series.
    Best,
    /// Has a file of this format (a RAW+JPEG pair has both).
    Format {
        format: FileFormat,
    },
    /// The camera's name, as the app shows it, contains this text. Case,
    /// spaces, `-` and `_` do not count ("iphone", "z8"), but numbers are
    /// whole: "z5" is not a Z 50.
    Camera {
        name: String,
    },
    /// The same for the lens.
    Lens {
        name: String,
    },
    /// A shooting setting from `min` to `max`, both included, as in
    /// `PhotoQuery`; one of the two may be missing.
    Setting {
        setting: RuleSetting,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        min: Option<f64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        max: Option<f64>,
    },
    /// This many faces.
    Faces {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        min: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        max: Option<u32>,
    },
    /// In this project.
    Project {
        #[ts(type = "number")]
        id: i64,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum RuleFlag {
    Picked,
    /// Suggested by the app, without a flag of its own.
    AutoPicked,
    /// Neither picked nor rejected (auto-picked photos included).
    Unflagged,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum RuleSetting {
    Iso,
    /// Exposure time in seconds.
    Shutter,
    /// The f-number.
    Aperture,
    /// Millimetres, as the lens says it.
    FocalLength,
}

/// A kind of photo file.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum FileFormat {
    Raw,
    Jpeg,
    /// HEIC, HEIF and AVIF.
    Heif,
    Png,
    Tiff,
    Webp,
}

impl From<FileFormat> for MediaFormat {
    fn from(f: FileFormat) -> Self {
        match f {
            FileFormat::Raw => Self::Raw,
            FileFormat::Jpeg => Self::Jpeg,
            FileFormat::Heif => Self::Heif,
            FileFormat::Png => Self::Png,
            FileFormat::Tiff => Self::Tiff,
            FileFormat::Webp => Self::Webp,
        }
    }
}

impl PhotoRule {
    pub const MAX_GROUPS: usize = 20;
    pub const MAX_CONDITIONS: usize = 20;

    /// The message is for users.
    pub(crate) fn validate(&self) -> Result<(), String> {
        if self.any.len() > Self::MAX_GROUPS
            || self.any.iter().any(|g| g.all.len() > Self::MAX_CONDITIONS)
        {
            return Err("The photo rule has too many conditions.".into());
        }
        if self.any.iter().any(|g| g.all.is_empty()) {
            return Err("A group of the photo rule has no condition.".into());
        }
        self.any
            .iter()
            .flat_map(|g| &g.all)
            .try_for_each(RuleCondition::validate)
    }
}

impl RuleCondition {
    fn validate(&self) -> Result<(), String> {
        let ordered = |min: Option<f64>, max: Option<f64>| match (min, max) {
            (None, None) => Err("A range of the photo rule needs a value.".to_owned()),
            (Some(a), Some(b)) if a > b => {
                Err("A range of the photo rule ends before it starts.".to_owned())
            }
            _ if [min, max]
                .into_iter()
                .flatten()
                .any(|v| !v.is_finite() || v < 0.0) =>
            {
                Err("A range of the photo rule has an impossible value.".to_owned())
            }
            _ => Ok(()),
        };
        match self {
            Self::Rating { min } if !(1..=5).contains(min) => {
                Err("Stars in the photo rule must be 1-5.".into())
            }
            Self::Camera { name } | Self::Lens { name } if !is_searchable(name) => {
                Err("Name the camera or lens in the photo rule.".into())
            }
            Self::Setting { min, max, .. } => ordered(*min, *max),
            Self::Faces { min, max } => ordered(min.map(f64::from), max.map(f64::from)),
            _ => Ok(()),
        }
    }
}
