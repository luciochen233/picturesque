//! English.

use super::{Language, Tray};
use crate::work::Work;

pub(super) static ENGLISH: Language = Language {
    code: "en",
    name: "English",
    critiques: "",
    tray: Tray {
        show: "Show Picturesque Plus",
        quit: "Quit",
        work,
    },
};

fn work(work: &Work) -> String {
    match work {
        Work::Importing { done, total } => format!("Importing {done} of {total}"),
        Work::Scanning => "Scanning import folders".into(),
        Work::DeletingOriginals { done, total } => {
            format!("Deleting originals: {done} of {total}")
        }
        Work::DeletingRejects { done, total } => format!("Deleting rejects: {done} of {total}"),
        Work::Exporting { done, total } => format!("Exporting {done} of {total}"),
        Work::Downloading { name } => format!("Downloading {name}"),
        Work::Analyzing { done, total } => format!("Analyzing {done} of {total}"),
        Work::Critiquing { done, total } => format!("Writing critiques: {done} of {total}"),
        Work::AnalysisWaits(None) => "Analysis waits".into(),
        Work::AnalysisWaits(Some(reason)) => format!("Analysis waits: {reason}"),
        Work::CritiquesWait(None) => "Critiques wait".into(),
        Work::CritiquesWait(Some(reason)) => format!("Critiques wait: {reason}"),
    }
}
