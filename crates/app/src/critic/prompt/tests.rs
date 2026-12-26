use super::*;

/// The styles that judge the photo's quality.
const QUALITY: [CriticPreset; 3] = [
    CriticPreset::Professional,
    CriticPreset::Amateur,
    CriticPreset::Beginner,
];

fn keys(style: CriticPreset) -> Vec<String> {
    let schema = Critique::schema(style);
    let keys: Vec<String> = schema["properties"]
        .as_object()
        .unwrap()
        .keys()
        .cloned()
        .collect();
    let required: Vec<&str> = schema["required"]
        .as_array()
        .unwrap()
        .iter()
        .map(|k| k.as_str().unwrap())
        .collect();
    assert_eq!(keys, required, "{style:?}");
    keys
}

#[test]
fn the_prompts_and_keys_are_pinned_so_a_change_is_deliberate() {
    // (style, fingerprint of the instructions, their length, rubric key). The
    // keys are built from the serialized name, so they stay stable if the Rust
    // variant is renamed; Professional hashes only the version and the rubric,
    // as it did before presets.
    let cases = [
        (
            CriticPreset::Professional,
            "15e3c4f8e2b17ea7",
            4451,
            "56232e6259b4cdbb",
        ),
        (
            CriticPreset::Amateur,
            "f32246b47ae3b12e",
            4281,
            "7af3bfa2d832dc7d",
        ),
        (
            CriticPreset::Beginner,
            "73084c9be54e01dc",
            4378,
            "f77730e0814c6b3a",
        ),
        (
            CriticPreset::Backup,
            "38ac9bda7a3b97a2",
            3475,
            "82f4821a4d2cb1a5",
        ),
    ];
    let got = CriticPreset::ALL.map(|style| {
        let prompt = system_prompt(style, DEFAULT_RUBRIC);
        (
            style,
            fingerprint(&prompt),
            prompt.len(),
            rubric_key(style, DEFAULT_RUBRIC),
        )
    });
    let want = cases.map(|(style, print, len, key)| (style, print.into(), len, key.into()));
    assert_eq!(got, want);
}

#[test]
fn as_str_matches_the_serialized_name() {
    for preset in CriticPreset::ALL {
        assert_eq!(
            serde_json::to_string(&preset).unwrap(),
            format!("\"{}\"", preset.as_str())
        );
    }
}

/// The context holds 3,072 tokens: the instructions, the request and the
/// photo (about 500) and a reply of up to 768. English text has about 4.2
/// characters per token.
#[test]
fn the_instructions_leave_room_for_the_photo_and_the_reply() {
    for style in CriticPreset::ALL {
        let len = system_prompt(style, DEFAULT_RUBRIC).len();
        assert!((2_000..6_000).contains(&len), "{style:?}: {len}");
    }
}

#[test]
fn each_style_has_its_voice_and_its_scale_and_shares_the_rest() {
    // (style, phrase only it has, what it gives the ordinary photo)
    let cases = [
        (
            CriticPreset::Professional,
            "strict juror",
            "30 to 60: 3.5 to 4.9",
        ),
        (
            CriticPreset::Amateur,
            "demanding but fair coach",
            "30 to 60: 4.0 to 5.4",
        ),
        (
            CriticPreset::Beginner,
            "kind teacher",
            "30 to 60: 5.0 to 6.4",
        ),
    ];
    for (style, voice, ordinary) in cases {
        let prompt = system_prompt(style, "MY RUBRIC");
        for phrase in [voice, ordinary] {
            assert!(prompt.contains(phrase), "{style:?}: {phrase}");
            for other in CriticPreset::ALL.into_iter().filter(|o| *o != style) {
                assert!(
                    !system_prompt(other, "MY RUBRIC").contains(phrase),
                    "{other:?}: {phrase}"
                );
            }
        }
        for shared in [
            "MY RUBRIC",
            "The shot data in the request is not evidence",
            "there is no smaller f-number to advise",
            "A higher ISO always adds noise",
            "never advise blur",
            "Reply with JSON only.",
        ] {
            assert!(prompt.contains(shared), "{style:?}: {shared}");
        }
    }
}

/// The helper does not show the model the schema, so what a field means and
/// which words it takes must be in the instructions, in the schema's order.
#[test]
fn the_instructions_explain_every_field_of_the_schema() {
    for style in CriticPreset::ALL {
        let prompt = system_prompt(style, DEFAULT_RUBRIC);
        let schema = Critique::schema(style);
        for (key, field) in schema["properties"].as_object().unwrap() {
            assert!(prompt.contains(&format!("\"{key}\":")), "{style:?}: {key}");
            let words = field["enum"]
                .as_array()
                .or(field["items"]["enum"].as_array());
            for word in words.into_iter().flatten() {
                let word = word.as_str().unwrap();
                assert!(prompt.contains(word), "{style:?}: {key}: {word}");
            }
        }
    }
}

#[test]
fn the_rubric_key_tells_the_styles_and_rubrics_apart_but_backup_has_no_rubric() {
    let mut keys = Vec::new();
    for preset in QUALITY {
        for rubric in [DEFAULT_RUBRIC, "Only the light."] {
            keys.push(rubric_key(preset, rubric));
        }
    }
    let backup = rubric_key(CriticPreset::Backup, DEFAULT_RUBRIC);
    assert_eq!(backup, rubric_key(CriticPreset::Backup, "Only the light."));
    keys.push(backup);
    let unique: std::collections::HashSet<_> = keys.iter().collect();
    assert_eq!(unique.len(), keys.len());

    let prompt = system_prompt(CriticPreset::Backup, "MY RUBRIC");
    assert_eq!(prompt, system_prompt(CriticPreset::Backup, DEFAULT_RUBRIC));
    assert!(!prompt.contains("MY RUBRIC"));
}

#[test]
fn the_reasons_come_before_the_rating_and_backup_asks_for_no_advice() {
    for style in QUALITY {
        assert_eq!(
            keys(style),
            [
                "weaknesses",
                "issues",
                "strengths",
                "summary",
                "better_than",
                "rating",
                "potential",
                "fixable",
                "scene",
                "fix_steps",
                "improvements",
                "camera_tips"
            ],
            "{style:?}"
        );
    }
    assert_eq!(
        keys(CriticPreset::Backup),
        [
            "who",
            "what",
            "strengths",
            "weaknesses",
            "summary",
            "rating"
        ]
    );
}

#[test]
fn only_backup_rates_from_zero() {
    // (style, rating in the reply, rating read)
    let cases = [
        (CriticPreset::Professional, 0.0, 1.0),
        (CriticPreset::Amateur, 0.0, 1.0),
        (CriticPreset::Beginner, 0.0, 1.0),
        (CriticPreset::Backup, 0.0, 0.0),
        (CriticPreset::Backup, -2.0, 0.0),
        (CriticPreset::Backup, 0.5, 0.5),
        (CriticPreset::Backup, 12.0, 10.0),
        (CriticPreset::Professional, 6.3, 6.3),
    ];
    for (style, said, want) in cases {
        assert_eq!(
            Critique::schema(style)["properties"]["rating"]["minimum"].as_f64(),
            Some(f64::from(style.lowest())),
            "{style:?}"
        );
        let reply = json!({ "summary": "A blank wall.", "rating": said }).to_string();
        let c = Critique::parse(style, &reply).unwrap();
        assert_eq!(c.rating, want, "{style:?} {said}");
    }
}

#[test]
fn a_reply_in_each_style_reads_as_a_critique() {
    let backup = r#"{"who": "several_faces", "what": "milestone",
        "strengths": ["Two people laughing on their wedding day."], "weaknesses": [],
        "summary": "A couple at their wedding; keep it.", "rating": 10}"#;
    let c = Critique::parse(CriticPreset::Backup, backup).unwrap();
    assert_eq!(c.rating, 10.0);
    assert_eq!(c.strengths, ["Two people laughing on their wedding day."]);
    assert!(c.weaknesses.is_empty() && c.issues.is_empty());
    assert_eq!((c.potential, c.fixable, c.scene), (None, None, None));

    let quality = r#"{"weaknesses": ["The lamp behind the left head."],
        "issues": ["busy_background"], "strengths": ["None."], "summary": "A plain record.",
        "better_than": 45, "rating": 4.2, "potential": 5, "fixable": "easy", "scene": "event",
        "fix_steps": ["Crop the lamp away."], "improvements": [], "camera_tips": []}"#;
    for style in QUALITY {
        let c = Critique::parse(style, quality).unwrap();
        assert_eq!((c.rating, c.potential), (4.2, Some(5.0)));
        assert_eq!(c.issues, [Issue::BusyBackground]);
        // Said only because the schema asks for a point.
        assert!(c.strengths.is_empty());
    }
    // A server's model that ignores the schema: Backup keeps no advice.
    let c = Critique::parse(CriticPreset::Backup, quality).unwrap();
    assert_eq!(c.weaknesses.len(), 1);
    assert!(c.issues.is_empty() && c.fix_steps.is_empty());
    assert_eq!((c.potential, c.fixable, c.scene), (None, None, None));
}

#[test]
fn long_lists_are_cut() {
    let many = |n: usize| (0..n).map(|i| format!("Point {i}.")).collect::<Vec<_>>();
    let reply = json!({ "weaknesses": many(9), "strengths": many(9), "summary": " Long. ",
        "rating": 5, "fix_steps": many(9), "improvements": many(9), "camera_tips": many(9) })
    .to_string();
    for style in CriticPreset::ALL {
        let c = Critique::parse(style, &reply).unwrap();
        assert_eq!(c.summary, "Long.");
        assert_eq!((c.weaknesses.len(), c.strengths.len()), (5, 5));
        let advice = if style == CriticPreset::Backup { 0 } else { 4 };
        for list in [&c.fix_steps, &c.improvements, &c.camera_tips] {
            assert_eq!(list.len(), advice, "{style:?}");
        }
    }
}
