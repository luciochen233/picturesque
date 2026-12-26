use super::*;
use crate::background::PauseReason;

/// Every kind of work, the waiting ones with every reason that passes.
fn all_work() -> Vec<Work> {
    let (done, total) = (3, 40);
    let mut all = vec![
        Work::Importing { done, total },
        Work::Scanning,
        Work::DeletingOriginals { done, total },
        Work::DeletingRejects { done, total },
        Work::Exporting { done, total },
        Work::Downloading {
            name: "CLIP".into(),
        },
        Work::Analyzing { done, total },
        Work::Critiquing { done, total },
        Work::AnalysisWaits(None),
        Work::CritiquesWait(None),
    ];
    for reason in [
        PauseReason::InUse { minutes: 15 },
        PauseReason::ScreenInUse,
        PauseReason::Busy,
        PauseReason::Memory,
        PauseReason::Import,
        PauseReason::Analysis,
    ] {
        assert!(reason.passes());
        all.push(Work::AnalysisWaits(Some(reason.clone())));
        all.push(Work::CritiquesWait(Some(reason)));
    }
    all
}

#[test]
fn finds_a_language_by_its_code() {
    for (code, found) in [
        ("en", "en"),
        ("zh-Hans", "zh-Hans"),
        ("zh-hans", "zh-Hans"),
        // Not known here: English.
        ("uk", "en"),
        ("", "en"),
    ] {
        assert_eq!(language(code).code, found, "{code}");
    }
}

#[test]
fn every_language_of_the_interface_is_known_here() {
    let messages = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../ui/src/lib/i18n/messages"
    );
    let mut found = 0;
    for file in std::fs::read_dir(messages).unwrap() {
        let path = file.unwrap().path();
        let code = path.file_stem().unwrap().to_str().unwrap().to_owned();
        assert_eq!(language(&code).code, code, "add crates/app/src/language/");
        found += 1;
    }
    assert_eq!(found, LANGUAGES.len());
}

#[test]
fn the_tray_says_each_kind_of_work_differently() {
    for language in LANGUAGES {
        let mut lines: Vec<String> = all_work().iter().map(language.tray.work).collect();
        for (line, work) in lines.iter().zip(all_work()) {
            // One line that fits a menu.
            assert!(line.chars().count() < 80 && !line.contains('\n'), "{line}");
            if let Work::Importing { .. } = work {
                assert!(line.contains('3') && line.contains("40"), "{line}");
            }
        }
        lines.sort_unstable();
        lines.dedup();
        assert_eq!(lines.len(), all_work().len(), "{}", language.code);
    }
}

#[test]
fn the_critic_is_told_how_to_translate() {
    for language in LANGUAGES {
        assert!(!language.name.is_empty());
        assert_eq!(language.critiques.is_empty(), language.code == "en");
    }
}
