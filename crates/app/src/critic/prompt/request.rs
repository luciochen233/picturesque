//! What the model is told about one photo.

use picturesque_core::media::MediaFormat;
use picturesque_core::metadata::CaptureMetadata;
use picturesque_core::photo::Photo;

use crate::settings::CriticPreset;

/// The request beside the photo: the camera and lens, how it was shot and
/// whether the original is a RAW file. Empty parts are left out. How much a
/// photo is worth keeping depends on none of them, so Backup is not told:
/// a small model would only find reasons in the settings.
pub(in crate::critic) fn user_prompt(style: CriticPreset, photo: &Photo) -> String {
    if style == CriticPreset::Backup {
        return "How much is this photo worth keeping?".into();
    }
    let mut prompt = String::from("Critique this photo.");
    if let Some(gear) = gear(&photo.metadata) {
        prompt.push_str(&format!(" Gear: {gear}."));
    }
    if let Some(shot) = shot_data(&photo.metadata) {
        prompt.push_str(&format!(" Shot data: {shot}."));
    }
    if photo.assets.raw().is_some() {
        prompt.push_str(" The original is a RAW file.");
    } else if photo
        .assets
        .image()
        .is_some_and(|a| a.format == MediaFormat::Jpeg)
    {
        prompt.push_str(" The original is a JPEG; it has little room for recovery.");
    }
    prompt
}

/// Longest camera or lens name sent to the model.
const MAX_GEAR_CHARS: usize = 64;

/// EXIF text made safe to put in the prompt: control characters become
/// spaces, whitespace collapses and the length is capped.
fn tidy_gear(text: &str) -> String {
    let cleaned: String = text
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    let words: Vec<&str> = cleaned.split_whitespace().collect();
    words
        .join(" ")
        .chars()
        .take(MAX_GEAR_CHARS)
        .collect::<String>()
        .trim_end()
        .to_owned()
}

/// "Sony ILCE-7M4 with FE 35mm F1.8", with what is known.
fn gear(m: &CaptureMetadata) -> Option<String> {
    let camera = m.camera.as_ref().map(|c| {
        let model = &tidy_gear(&c.model);
        let brand = tidy_gear(&c.brand());
        // Many models repeat the make ("Canon EOS R5").
        if model.to_lowercase().starts_with(&brand.to_lowercase()) {
            model.to_owned()
        } else {
            format!("{brand} {model}")
        }
    });
    let lens = m.lens.as_deref().map(tidy_gear).filter(|l| !l.is_empty());
    match (camera.filter(|c| !c.trim().is_empty()), lens) {
        (Some(c), Some(l)) => Some(format!("{c} with {l}")),
        (Some(c), None) => Some(c),
        (None, Some(l)) => Some(format!("lens {l}")),
        (None, None) => None,
    }
}

/// "ISO 800, 1/60 s, f/2.8, 35 mm", with what is known.
fn shot_data(m: &CaptureMetadata) -> Option<String> {
    let e = &m.exposure;
    let mut parts = Vec::new();
    if let Some(iso) = e.iso {
        parts.push(format!("ISO {iso}"));
    }
    if let Some(t) = e.exposure_time {
        let seconds = t.seconds();
        if seconds > 0.0 && seconds < 0.5 {
            parts.push(format!("1/{} s", (1.0 / seconds).round()));
        } else if seconds > 0.0 {
            parts.push(format!("{seconds} s"));
        }
    }
    if let Some(f) = e.f_number {
        let widest = m.lens.as_deref().and_then(widest_aperture);
        parts.push(match widest {
            Some(w) if (f - w).abs() < 0.05 => {
                format!("f/{f} (wide open, the lens goes no wider)")
            }
            Some(w) if f > w => format!("f/{f} (the lens opens to f/{w})"),
            _ => format!("f/{f}"),
        });
    }
    if let Some(mm) = e.focal_length_mm {
        parts.push(format!("{mm} mm"));
    }
    (!parts.is_empty()).then(|| parts.join(", "))
}

/// The widest aperture a lens has at every zoom: 4 for "24-120mm f/4 S". The
/// model does not work this out and advises f/2.8 for such a lens, so it is
/// told. `None` when the name has none or a range ("F3.5-5.6"), whose widest
/// aperture depends on the zoom.
fn widest_aperture(lens: &str) -> Option<f32> {
    named_aperture(lens).and_then(|(widest, range)| (!range).then_some(widest))
}

/// The smallest f-number a lens can do at any zoom: 3.5 for "F3.5-5.6".
pub(super) fn smallest_f_number(lens: &str) -> Option<f32> {
    named_aperture(lens).map(|(widest, _)| widest)
}

/// The first f-number in a lens name and whether a range follows it.
fn named_aperture(lens: &str) -> Option<(f32, bool)> {
    let lens = lens.to_ascii_lowercase();
    lens.match_indices('f').find_map(|(at, _)| {
        // The F of "EF50mm" or "AF" is not an f-number.
        if lens[..at].ends_with(|c: char| c.is_alphanumeric()) {
            return None;
        }
        let text = lens[at + 1..].trim_start_matches('/');
        let end = text
            .find(|c: char| !(c.is_ascii_digit() || c == '.'))
            .unwrap_or(text.len());
        let range = text[end..].starts_with(['-', '–']);
        let number: f32 = text[..end].trim_end_matches('.').parse().ok()?;
        (0.7..=32.0).contains(&number).then_some((number, range))
    })
}

#[cfg(test)]
mod tests;
