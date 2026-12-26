//! Critiques in another language than English.
//!
//! The model judges and writes in English, whatever language the critique is
//! for, and then translates its own text (ADR-0016). Asked to judge in
//! Chinese, it rated the same photos up to three points lower, and the
//! checks of its advice (`prompt/tips.rs`) would need the words of every
//! language.

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use super::prompt::Critique;
use crate::language::Language;

/// What a person reads of a critique.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
#[derive(Default)]
pub(super) struct Texts {
    pub summary: String,
    pub strengths: Vec<String>,
    pub weaknesses: Vec<String>,
    pub fix_steps: Vec<String>,
    pub improvements: Vec<String>,
    pub camera_tips: Vec<String>,
}

impl Texts {
    pub(super) fn of(c: &Critique) -> Self {
        Self {
            summary: c.summary.clone(),
            strengths: c.strengths.clone(),
            weaknesses: c.weaknesses.clone(),
            fix_steps: c.fix_steps.clone(),
            improvements: c.improvements.clone(),
            camera_tips: c.camera_tips.clone(),
        }
    }

    /// The critique with these texts instead of its own.
    pub(super) fn put_into(self, c: Critique) -> Critique {
        Critique {
            summary: self.summary,
            strengths: self.strengths,
            weaknesses: self.weaknesses,
            fix_steps: self.fix_steps,
            improvements: self.improvements,
            camera_tips: self.camera_tips,
            ..c
        }
    }

    fn lists(&self) -> [(&'static str, &Vec<String>); 5] {
        [
            ("strengths", &self.strengths),
            ("weaknesses", &self.weaknesses),
            ("fix_steps", &self.fix_steps),
            ("improvements", &self.improvements),
            ("camera_tips", &self.camera_tips),
        ]
    }

    /// The request beside the instructions: the texts, without empty lists.
    pub(super) fn prompt(&self) -> String {
        let mut texts = Map::from_iter([("summary".to_owned(), json!(self.summary))]);
        for (name, list) in self.lists() {
            if !list.is_empty() {
                texts.insert(name.to_owned(), json!(list));
            }
        }
        Value::Object(texts).to_string()
    }

    /// A translation has as many points as these texts, one for each.
    pub(super) fn schema(&self) -> Value {
        let mut properties = Map::from_iter([(
            "summary".to_owned(),
            json!({ "type": "string", "minLength": 1 }),
        )]);
        for (name, list) in self.lists() {
            if !list.is_empty() {
                properties.insert(
                    name.to_owned(),
                    json!({ "type": "array", "items": { "type": "string", "minLength": 1 },
                        "minItems": list.len(), "maxItems": list.len() }),
                );
            }
        }
        let required: Vec<String> = properties.keys().cloned().collect();
        json!({ "type": "object", "properties": properties, "required": required })
    }

    /// The translation of these texts in a model's reply; `None` when it is
    /// none or a point is missing. Advice that got a value of the
    /// translator's own ("such as f/2.8") is left out: nothing checked that
    /// one against the photo (`prompt/tips.rs`).
    pub(super) fn parse(&self, reply: &str) -> Option<Self> {
        let reply = reply.rsplit("</think>").next().unwrap_or(reply);
        let (start, end) = (reply.find('{')?, reply.rfind('}')?);
        let mut t: Self = serde_json::from_str(reply.get(start..=end)?).ok()?;
        t.summary = t.summary.trim().to_owned();
        let complete = !t.summary.is_empty()
            && self
                .lists()
                .iter()
                .zip(t.lists())
                .all(|((_, own), (_, new))| {
                    own.len() == new.len() && new.iter().all(|p| !p.trim().is_empty())
                });
        if !complete {
            return None;
        }
        for (own, new) in [
            (&self.fix_steps, &mut t.fix_steps),
            (&self.improvements, &mut t.improvements),
            (&self.camera_tips, &mut t.camera_tips),
        ] {
            let mut own = own.iter();
            new.retain(|tip| own.next().is_some_and(|own| names_no_other_value(tip, own)));
        }
        Some(t)
    }
}

/// Whether every number in `tip` is in `own` too.
fn names_no_other_value(tip: &str, own: &str) -> bool {
    let own: Vec<&str> = numbers(own).collect();
    numbers(tip).all(|n| own.contains(&n))
}

fn numbers(text: &str) -> impl Iterator<Item = &str> {
    text.split(|c: char| !(c.is_ascii_digit() || c == '.'))
        .map(|n| n.trim_matches('.'))
        .filter(|n| !n.is_empty())
}

/// The translator's instructions.
pub(super) fn instructions(language: &Language) -> String {
    format!(
        "You translate critiques of photos from English into {}. Write as a photography teacher \
who speaks it from birth would say it: natural and short, never word for word. Keep the meaning \
and the tone. Keep every number and camera value as it is (f/2.8, 1/250 s, ISO 800, 50 mm, +2/3 \
EV). Translate each text by itself, in the same order; add nothing and leave nothing out, and \
leave no English word but names and units. {}\n\n\
Reply with JSON only, with the same keys.",
        language.name, language.critiques
    )
}

/// The key of a language's texts in a stored critique.
pub(super) const TRANSLATIONS: &str = "translations";

/// A stored critique's translation, if it has one.
pub(super) fn stored(critique: &Value, code: &str) -> Option<Texts> {
    serde_json::from_value(critique[TRANSLATIONS].get(code)?.clone()).ok()
}

/// The summary of a stored critique, in a language if it has it.
pub(crate) fn summary<'a>(critique: &'a Value, code: &str) -> Option<&'a str> {
    critique[TRANSLATIONS][code]["summary"]
        .as_str()
        .or_else(|| critique["critique"]["summary"].as_str())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn texts() -> Texts {
        Texts {
            summary: "A warm moment.".into(),
            strengths: vec!["Her smile.".into()],
            weaknesses: vec!["The chair on the right.".into(), "Flat light.".into()],
            ..Texts::default()
        }
    }

    #[test]
    fn a_translation_has_a_text_for_each() {
        let own = texts();
        let whole = json!({ "summary": "温馨的瞬间。", "strengths": ["她的笑容。"],
            "weaknesses": ["右侧的椅子。", "光线平淡。"] });
        let translated = own.parse(&whole.to_string()).unwrap();
        assert_eq!(translated.weaknesses[1], "光线平淡。");
        assert!(translated.fix_steps.is_empty());

        for (key, value) in [
            ("summary", json!(" ")),
            ("strengths", json!([])),
            ("weaknesses", json!(["右侧的椅子。"])),
            ("weaknesses", json!(["右侧的椅子。", ""])),
            ("fix_steps", json!(["裁剪。"])),
        ] {
            let mut reply = whole.clone();
            reply[key] = value;
            assert_eq!(own.parse(&reply.to_string()), None, "{reply}");
        }
        assert_eq!(own.parse("no"), None);
    }

    #[test]
    fn advice_with_a_value_the_english_lacks_is_left_out() {
        for (own, new, kept) in [
            ("Use a wider aperture.", "用更大的光圈（如 f/2.8）。", false),
            ("Use a wider aperture.", "用更大的光圈。", true),
            ("Try 1/250s at f/2.8.", "试试 f/2.8、1/250 s。", true),
            ("Try 1/250s.", "试试 1/500 s。", false),
            ("Crop 10% off.", "裁掉 10%。", true),
        ] {
            let own = Texts {
                summary: "A party.".into(),
                camera_tips: vec![own.into(), "Wait for a smile.".into()],
                ..Texts::default()
            };
            let reply = json!({ "summary": "派对。", "camera_tips": [new, "等待笑容。"] });
            let tips = own.parse(&reply.to_string()).unwrap().camera_tips;
            assert_eq!(tips.len(), 1 + usize::from(kept), "{new}");
            assert_eq!(tips.last().unwrap(), "等待笑容。");
        }
    }

    #[test]
    fn asks_only_for_what_there_is() {
        let own = texts();
        let schema = own.schema();
        assert_eq!(
            schema["required"],
            json!(["summary", "strengths", "weaknesses"])
        );
        assert_eq!(schema["properties"]["weaknesses"]["minItems"], 2);
        assert_eq!(schema["properties"]["weaknesses"]["maxItems"], 2);
        let prompt: Value = serde_json::from_str(&own.prompt()).unwrap();
        assert_eq!(prompt["strengths"], json!(["Her smile."]));
        assert_eq!(prompt.get("fix_steps"), None);
    }
}
