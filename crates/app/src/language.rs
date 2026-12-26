//! The languages the backend writes in: critiques and the tray's texts.
//!
//! Everything else it says is English, translated by the interface where it
//! is shown (ADR-0020). A further language is one more file here and a line
//! in [`LANGUAGES`]; the compiler and the tests say what it lacks.

mod en;
mod zh_hans;

use crate::work::Work;

/// What the backend knows of a language.
#[derive(Debug)]
pub struct Language {
    /// Its BCP 47 code, the same as in the interface (`languages.ts`).
    pub code: &'static str,
    /// Its name in English, for the critic, which translates its critiques.
    pub name: &'static str,
    /// What the critic should know when it translates: how to address the
    /// reader, the usual terms. Empty for English.
    pub critiques: &'static str,
    pub tray: Tray,
}

/// The tray's texts.
#[derive(Debug)]
pub struct Tray {
    pub show: &'static str,
    pub quit: &'static str,
    /// One line about the work the app does or waits for.
    pub work: fn(&Work) -> String,
}

pub static LANGUAGES: [&Language; 2] = [&en::ENGLISH, &zh_hans::SIMPLIFIED_CHINESE];

/// The language with a code; English for one the backend does not know.
pub fn language(code: &str) -> &'static Language {
    LANGUAGES
        .into_iter()
        .find(|l| l.code.eq_ignore_ascii_case(code))
        .unwrap_or(&en::ENGLISH)
}

#[cfg(test)]
mod tests;
