//! Checks the flaws and the advice against what the model can know, first of
//! all the shot data. A small model sometimes
//! suggests the setting the photo was already taken with ("use f/4 at
//! 12 mm" for an f/4, 12 mm shot), states the effect of the aperture the
//! wrong way round ("f/5.6 for a shallower depth of field"), promises a
//! higher ISO without noise, lowers the ISO for low light, names an aperture the lens does not have or
//! lists a new shot among the edits. Such a tip is dropped rather than shown;
//! precision matters more than keeping every tip.

use picturesque_core::metadata::{CaptureMetadata, Exposure};

use super::request::smallest_f_number;
use super::{Critique, Issue, Scene};

/// Words that make a mention of a value a suggestion to use it.
const CHANGE_WORDS: [&str; 9] = [
    "use",
    "try",
    "set",
    "switch",
    "consider",
    "shoot",
    "choose",
    "open",
    "stop down",
];

/// Phrases that promise a shallower depth of field or more blur.
const SHALLOWER: [&str; 7] = [
    "shallow",
    "blurrier background",
    "more background blur",
    "separate the subject",
    "reduce background clutter",
    "reducing background clutter",
    "less background clutter",
];

/// Phrases that promise a deeper depth of field.
const DEEPER: [&str; 5] = [
    "more depth of field",
    "deeper depth of field",
    "greater depth of field",
    "more of the scene in focus",
    "sharper throughout",
];

/// Phrases that promise less noise.
const LESS_NOISE: [&str; 6] = [
    "without noise",
    "without introducing",
    "without adding noise",
    "less noise",
    "reduce noise",
    "reducing noise",
];

/// Phrases for what only a higher ISO helps with.
const NEEDS_MORE_ISO: [&str; 7] = [
    "low light",
    "low-light",
    "dim ",
    "faster shutter",
    "increase iso",
    "increase the iso",
    "raise the iso",
];

/// Words that belong to taking a photo, not to editing it.
const NEW_SHOT: [&str; 8] = [
    "reshoot",
    "re-shoot",
    "retake",
    "shutter speed",
    "aperture",
    "f/",
    "tripod",
    "focus mode",
];

/// Hedged claims of softness. The model sees a copy of 768 pixels, in which
/// a slightly soft face and a sharp one look the same; it says this of sharp
/// photos too.
const HARDLY_SOFT: [&str; 6] = [
    "slightly soft",
    "slightly out of focus",
    "slightly blurr",
    "slightly unsharp",
    "softly out of focus",
    "a bit soft",
];

/// Words of a flaw that is about focus.
const FOCUS: [&str; 4] = ["focus", "soft", "blur", "sharp"];

/// Words that make an off-centre subject a flaw: something is lost by it.
const LOST: [&str; 8] = [
    "cut off",
    "cutting off",
    "cuts off",
    "cropped",
    "block",
    "obscure",
    "hidden",
    "too close to",
];

/// Words of a flaw that is about where things are.
const PLACE: [&str; 4] = ["placement", "composition", "center", "centre"];

fn has(text: &str, words: &[&str]) -> bool {
    let text = text.to_lowercase();
    words.iter().any(|w| text.contains(w))
}

/// Whether the flaw is only that the subject is not in the middle, which is
/// as often a strength. The model says it of most photos, told or not that
/// it is no flaw, and Insights would make it the first thing to work on.
fn only_off_centre(flaw: &str) -> bool {
    has(flaw, &["off-cent", "off cent"]) && !has(flaw, &LOST)
}

impl Critique {
    /// Removes the flaws that are none or that nobody could see in the small
    /// copy the model gets. The kind goes too, unless another flaw is of it.
    pub(super) fn drop_false_flaws(&mut self) {
        let mut drop = |is_false: &dyn Fn(&str) -> bool, kind: Issue, words: &[&str]| {
            let before = self.weaknesses.len();
            self.weaknesses.retain(|w| !is_false(w));
            if self.weaknesses.len() < before && !self.weaknesses.iter().any(|w| has(w, words)) {
                self.issues.retain(|i| *i != kind);
            }
        };
        drop(&|w| has(w, &HARDLY_SOFT), Issue::MissedFocus, &FOCUS);
        drop(&only_off_centre, Issue::SubjectPlacement, &PLACE);
    }

    /// Removes the camera tips and improvements that contradict the shot or
    /// its kind of photo, and the edits that are none.
    pub(in crate::critic) fn check_against(&mut self, photo: &CaptureMetadata) {
        self.drop_false_flaws();
        let shot = &photo.exposure;
        let widest = photo.lens.as_deref().and_then(smallest_f_number);
        let context = self.scene.is_some_and(Scene::wants_context);
        let keep = |tip: &String| {
            tip_fits(tip, shot)
                && lens_can(tip, widest)
                && !(context && blurs_background(tip, shot))
        };
        self.camera_tips.retain(keep);
        self.improvements.retain(keep);
        self.fix_steps.retain(|step| is_an_edit(step));
    }
}

/// Whether a step can be done to the photo as it is. A crop only takes away,
/// so one "to include" something is none.
fn is_an_edit(step: &str) -> bool {
    let text = step.to_lowercase();
    !(NEW_SHOT.iter().any(|w| text.contains(w))
        || (text.contains("crop") && text.contains("to include")))
}

fn tip_fits(tip: &str, shot: &Exposure) -> bool {
    let text = tip.to_lowercase();
    let suggests = CHANGE_WORDS.iter().any(|w| text.contains(w));
    let apertures = numbers_after(&text, "f/");
    let lengths = numbers_before(&text, "mm");
    // "ISO 800" and "increase the ISO to 800".
    let mut isos = numbers_after(&text, "iso ");
    isos.extend(numbers_after(&text, "iso to "));

    if suggests
        && (all_equal(&apertures, shot.f_number)
            || all_equal(&lengths, shot.focal_length_mm)
            || all_equal(&isos, shot.iso.map(|i| i as f32)))
    {
        return false;
    }
    // A higher ISO always adds noise.
    if LESS_NOISE.iter().any(|p| text.contains(p))
        && (text.contains("higher iso")
            || shot
                .iso
                .is_some_and(|was| isos.iter().any(|new| *new > was as f32)))
    {
        return false;
    }
    // "Increase ISO to 800" for a photo taken at 1250.
    if NEEDS_MORE_ISO.iter().any(|p| text.contains(p))
        && shot
            .iso
            .is_some_and(|was| !isos.is_empty() && isos.iter().all(|new| *new <= was as f32))
    {
        return false;
    }
    // The effect of the aperture, against the one in use.
    // "f/5.6 or f/8 instead of f/4" is about the first two.
    if let Some(shot_f) = shot.f_number {
        let others: Vec<f32> = apertures
            .iter()
            .copied()
            .filter(|f| (f - shot_f).abs() > 0.05)
            .collect();
        let all = |wrong: fn(f32, f32) -> bool| {
            !others.is_empty() && others.iter().all(|f| wrong(*f, shot_f))
        };
        let wants_shallower = SHALLOWER.iter().any(|p| text.contains(p));
        let wants_deeper = DEEPER.iter().any(|p| text.contains(p));
        if (wants_shallower && all(|new, was| new > was))
            || (wants_deeper && all(|new, was| new < was))
        {
            return false;
        }
    }
    // Without a number: "wider aperture" with "more depth of field".
    let wider = ["wider aperture", "open the aperture", "open up"];
    let narrower = ["narrower aperture", "smaller aperture", "stop down"];
    let says = |words: &[&str]| words.iter().any(|w| text.contains(w));
    !((says(&wider) && says(&DEEPER)) || (says(&narrower) && says(&SHALLOWER)))
}

/// Whether the lens has every aperture a tip names. A tip to take another
/// lens is about that one.
fn lens_can(tip: &str, widest: Option<f32>) -> bool {
    let text = tip.to_lowercase();
    let other_lens = text.contains("lens") || text.contains("prime");
    other_lens
        || widest.is_none_or(|widest| {
            numbers_after(&text, "f/")
                .iter()
                .all(|f| *f > widest - 0.05)
        })
}

/// Whether a tip asks for a blurred background or a wider aperture, which a
/// landscape, a building or a street scene rarely wants.
fn blurs_background(tip: &str, shot: &Exposure) -> bool {
    let text = tip.to_lowercase();
    let words = [
        "shallow",
        "background blur",
        "blur the background",
        "blurred background",
        "bokeh",
        "isolate",
        "wider aperture",
        "open up",
    ];
    if words.iter().any(|w| text.contains(w)) {
        return true;
    }
    // "f/2.8" when the shot was at f/5.6.
    match (shot.f_number, numbers_after(&text, "f/").as_slice()) {
        (Some(shot_f), [new_f]) => *new_f < shot_f - 0.05,
        _ => false,
    }
}

/// Whether the text names values and all of them are the shot's.
fn all_equal(found: &[f32], shot: Option<f32>) -> bool {
    shot.is_some_and(|s| !found.is_empty() && found.iter().all(|f| (f - s).abs() < 0.05))
}

/// Numbers that follow `marker`: "f/4.0" gives 4.0.
fn numbers_after(text: &str, marker: &str) -> Vec<f32> {
    text.match_indices(marker)
        .filter_map(|(at, m)| number(&text[at + m.len()..], false))
        .collect()
}

/// Numbers that end right before `unit`: "12mm" and "12 mm" give 12.
fn numbers_before(text: &str, unit: &str) -> Vec<f32> {
    text.match_indices(unit)
        .filter_map(|(at, _)| {
            let head = text[..at].trim_end();
            let start = head
                .rfind(|c: char| !(c.is_ascii_digit() || c == '.'))
                .map_or(0, |i| i + 1);
            number(&head[start..], true)
        })
        .collect()
}

fn number(text: &str, whole: bool) -> Option<f32> {
    let end = text
        .find(|c: char| !(c.is_ascii_digit() || c == '.'))
        .unwrap_or(text.len());
    let digits = text[..end].trim_end_matches('.');
    if whole && end != text.len() {
        return None;
    }
    digits.parse().ok()
}

#[cfg(test)]
mod tests;
