//! The critic's styles and the rules for their photos.

use serde_json::{Value, json};

use super::*;

/// The styles that run and whether for every photo.
fn running(critic: &CriticSettings) -> Vec<(CriticPreset, bool)> {
    critic
        .running()
        .map(|s| (s.style, s.photos == PhotoRule::default()))
        .collect()
}

#[test]
fn settings_from_before_there_were_styles_run_their_preset_for_every_photo() {
    for preset in ["professional", "amateur", "beginner"] {
        let settings: Settings = serde_json::from_value(json!({ "critic": {
            "enabled": true, "background": true, "preset": preset, "rubric": null } }))
        .unwrap();
        let critic = settings.critic;
        assert_eq!(running(&critic), [(critic.preset, true)], "{preset}");
        let styles: Vec<_> = critic.styles.iter().map(|s| s.style).collect();
        assert_eq!(styles, CriticPreset::ALL);
        // Saved and read again, they stay the same.
        let saved = serde_json::to_value(&critic).unwrap();
        assert_eq!(
            serde_json::from_value::<CriticSettings>(saved).unwrap(),
            critic
        );
    }
    // `background` is the master switch, and `enabled` that of all critiques.
    for off in ["enabled", "background"] {
        let mut critic = json!({ "enabled": true, "background": true });
        critic[off] = json!(false);
        let critic: CriticSettings = serde_json::from_value(critic).unwrap();
        assert_eq!(running(&critic), [], "{off}");
    }
}

#[test]
fn given_styles_are_completed_and_put_in_order() {
    let best = json!({ "any": [{ "all": [{ "kind": "best" }] }] });
    let critic: CriticSettings = serde_json::from_value(json!({
        "enabled": true, "background": true, "preset": "beginner",
        "styles": [
            { "style": "backup", "run": true, "photos": best },
            { "style": "professional", "run": true, "photos": { "any": [] } },
        ],
    }))
    .unwrap();
    let styles: Vec<_> = critic.styles.iter().map(|s| (s.style, s.run)).collect();
    assert_eq!(
        styles,
        [
            (CriticPreset::Professional, true),
            (CriticPreset::Amateur, false),
            // The main style runs only if told to.
            (CriticPreset::Beginner, false),
            (CriticPreset::Backup, true),
        ]
    );
    assert_eq!(
        running(&critic),
        [
            (CriticPreset::Professional, true),
            (CriticPreset::Backup, false)
        ]
    );
    // None may run, too.
    let none: CriticSettings =
        serde_json::from_value(json!({ "enabled": true, "background": true, "styles": [] }))
            .unwrap();
    assert_eq!(running(&none), []);
    assert_eq!(none.styles.len(), 4);
}

#[test]
fn backup_is_never_the_main_style() {
    let message = CriticSettings {
        preset: CriticPreset::Backup,
        ..Default::default()
    }
    .validate()
    .unwrap_err();
    assert!(message.contains("cannot be the main style"), "{message}");
}

#[test]
fn bad_rules_are_refused_in_words_for_users() {
    let condition = |condition: Value| json!({ "any": [{ "all": [condition] }] });
    let many = |n: usize, of: Value| -> Value { vec![of; n].into() };
    let best = json!({ "kind": "best" });
    // (rule, part of the message; `None` is fine)
    let cases = [
        (json!({ "any": [] }), None),
        (
            json!({ "any": [{ "all": [] }] }),
            Some("group of the photo rule has no condition"),
        ),
        (json!({ "any": many(20, json!({ "all": [best] })) }), None),
        (
            json!({ "any": many(21, json!({ "all": [best] })) }),
            Some("too many conditions"),
        ),
        (
            json!({ "any": [{ "all": many(21, best.clone()) }] }),
            Some("too many conditions"),
        ),
        (condition(json!({ "kind": "rating", "min": 5 })), None),
        (
            condition(json!({ "kind": "rating", "min": 0 })),
            Some("Stars in the photo rule must be 1-5"),
        ),
        (
            condition(json!({ "kind": "rating", "min": 6 })),
            Some("Stars in the photo rule must be 1-5"),
        ),
        (condition(json!({ "kind": "camera", "name": "z8" })), None),
        (
            condition(json!({ "kind": "camera", "name": "  " })),
            Some("Name the camera or lens"),
        ),
        (
            condition(json!({ "kind": "lens", "name": "-" })),
            Some("Name the camera or lens"),
        ),
        (
            condition(json!({ "kind": "setting", "setting": "focal_length", "max": 50.0 })),
            None,
        ),
        (
            condition(json!({ "kind": "setting", "setting": "iso" })),
            Some("needs a value"),
        ),
        (
            condition(json!({ "kind": "setting", "setting": "iso", "min": 800, "max": 100 })),
            Some("ends before it starts"),
        ),
        (
            condition(json!({ "kind": "setting", "setting": "shutter", "min": -1.0 })),
            Some("impossible value"),
        ),
        (
            condition(json!({ "kind": "faces", "min": 0, "max": 0 })),
            None,
        ),
        (
            condition(json!({ "kind": "faces", "min": 3, "max": 2 })),
            Some("ends before it starts"),
        ),
    ];
    for (rule, message) in cases {
        let mut critic = CriticSettings::default();
        // In any style, whether it runs or not.
        critic.styles[3].photos = serde_json::from_value(rule.clone()).unwrap();
        match (critic.validate(), message) {
            (Ok(()), None) => {}
            (Err(got), Some(want)) => assert!(got.contains(want), "{rule}: {got}"),
            (got, want) => panic!("{rule}: {got:?}, expected {want:?}"),
        }
    }
}
