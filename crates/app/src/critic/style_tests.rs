//! Critiques in several styles, side by side.

use picturesque_core::photo::PhotoId;
use serde_json::{Value, json};

use super::prompt::{DEFAULT_RUBRIC, system_prompt};
use super::stored_as;
use super::tests::setup;
use crate::analysis::technical::TechnicalAnalyzer;
use crate::api::{Api, ApiErrorCode};
use crate::ports::catalog::PhotoCatalog;
use crate::settings::CriticPreset;

/// The styles and whether each critique is outdated, as listed.
fn listed(api: &Api, id: i64) -> Vec<(String, bool)> {
    let views = api
        .call("get_critiques", json!({ "photo_id": id }))
        .unwrap();
    views
        .as_array()
        .unwrap()
        .iter()
        .map(|v| {
            let style = v["style"].as_str().unwrap().to_owned();
            (style, v["outdated"].as_bool().unwrap())
        })
        .collect()
}

fn set_critic(api: &Api, preset: &str, model: &str) {
    api.call(
        "update_settings",
        json!({ "critic": { "enabled": true, "backend": "server", "model": model,
                            "preset": preset } }),
    )
    .unwrap();
}

#[test]
fn a_photo_keeps_one_critique_per_style() {
    let (world, api, id) = setup(true, Some(&["qwen3-vl:4b", "other"]));
    let asked = || world.critic.asked.lock().unwrap().len();
    assert_eq!(listed(&api, id), []);
    let critique = |style: Option<&str>| {
        let mut args = json!({ "photo_id": id });
        if let Some(style) = style {
            args["style"] = json!(style);
        }
        api.call("critique_photo", args).unwrap()
    };
    let current = |styles: &[&str]| -> Vec<(String, bool)> {
        styles.iter().map(|s| ((*s).to_owned(), false)).collect()
    };
    // The lowest rating of this style is 0.
    *world.critic.reply.lock().unwrap() = r#"{"rating": 0, "summary": "A blurry floor."}"#.into();
    let view = critique(Some("backup"));
    assert_eq!(
        (&view["style"], &view["rating"], &view["score"]),
        (&json!("backup"), &json!(0.0), &json!(0.0))
    );
    assert_eq!(critique(Some("amateur"))["style"], "amateur");
    // The main style without a name.
    assert_eq!(critique(None)["style"], "professional");
    assert_eq!(asked(), 3);
    assert_eq!(
        listed(&api, id),
        current(&["professional", "amateur", "backup"])
    );
    let styles = [
        CriticPreset::Backup,
        CriticPreset::Amateur,
        CriticPreset::Professional,
    ];
    for (asked, style) in world.critic.asked.lock().unwrap().iter().zip(styles) {
        assert_eq!(asked.system, system_prompt(style, DEFAULT_RUBRIC));
    }

    // Another main style changes the order and nothing else.
    set_critic(&api, "amateur", "qwen3-vl:4b");
    assert_eq!(
        listed(&api, id),
        current(&["amateur", "professional", "backup"])
    );
    assert_eq!(critique(None)["style"], "amateur");
    critique(Some("professional"));
    assert_eq!(asked(), 3);

    // Another model makes them all outdated; each is redone on its own.
    set_critic(&api, "amateur", "other");
    critique(Some("professional"));
    let old = |style: &str, outdated| (style.to_owned(), outdated);
    assert_eq!(
        listed(&api, id),
        [
            old("amateur", true),
            old("professional", false),
            old("backup", true)
        ]
    );
}

#[test]
fn says_what_is_wrong_with_the_arguments() {
    let (_world, api, id) = setup(true, Some(&["qwen3-vl:4b"]));
    // (command, arguments, code, part of the message)
    let cases = [
        (
            "get_critiques",
            json!({ "photo_id": 999 }),
            ApiErrorCode::NotFound,
            "There is no photo 999.",
        ),
        (
            "critique_photo",
            json!({ "photo_id": id, "style": "poet" }),
            ApiErrorCode::InvalidArguments,
            "poet",
        ),
        (
            "count_rule_photos",
            json!({ "photos": { "any": [{ "all": [] }] } }),
            ApiErrorCode::InvalidArguments,
            "A group of the photo rule has no condition.",
        ),
        (
            "count_rule_photos",
            json!({ "photos": { "any": [{ "all": [{ "kind": "camera", "name": " - " }] }] } }),
            ApiErrorCode::InvalidArguments,
            "Name the camera or lens",
        ),
        (
            "count_rule_photos",
            json!({ "photos": { "any": [{ "all": [{ "kind": "colour" }] }] } }),
            ApiErrorCode::InvalidArguments,
            "colour",
        ),
        (
            "count_rule_photos",
            json!({}),
            ApiErrorCode::InvalidArguments,
            "photos",
        ),
        (
            "get_critique",
            json!({ "photo_id": id }),
            ApiErrorCode::UnknownCommand,
            "",
        ),
    ];
    for (command, args, code, message) in cases {
        let err = api.call(command, args.clone()).unwrap_err();
        assert_eq!(err.code, code, "{command} {args}: {}", err.message);
        assert!(err.message.contains(message), "{}", err.message);
    }
}

#[test]
fn only_the_main_style_counts_in_the_scores() {
    let (world, api, ids) = super::background::tests::setup(
        &(0..25).map(|i| i * 1000).collect::<Vec<_>>(),
        crate::settings::CriticIntensity::Full,
    );
    // The two styles rate the photos the other way round.
    for (i, id) in ids.iter().enumerate() {
        let technical = json!({
            "sharpness": 1.0, "exposure": 1.0, "noise": 1.0, "overall": 1.0,
            "laplacian_variance": 5_000.0, "highlights_clipped": 0.0,
            "shadows_clipped": 0.0, "mean_brightness": 0.5, "noise_sigma": 1.0,
        });
        world
            .catalog
            .store_analysis(*id, TechnicalAnalyzer::ID, &technical)
            .unwrap();
        for (style, rating) in [
            (CriticPreset::Professional, i),
            (CriticPreset::Beginner, ids.len() - i),
        ] {
            let stored = json!({ "model": "m", "rubric": "r",
                "critique": { "rating": 1.0 + rating as f64 * 0.3, "summary": "s" } });
            world
                .catalog
                .store_analysis(*id, stored_as(style), &stored)
                .unwrap();
        }
    }
    let (first, last) = (ids[0], ids[24]);
    let score = |id: PhotoId| {
        let photo = api.call("get_photo", json!({ "photo_id": id.0 })).unwrap();
        // The blend with nothing else known, and what filters use.
        let stored = world.catalog.scores.lock().unwrap()[&id];
        assert_eq!(stored.aesthetic, stored.critique);
        assert_eq!(photo["critique_score"], json!(stored.critique));
        photo["critique_score"].as_f64()
    };
    let main = |style: &str| set_critic(&api, style, "qwen3-vl:4b");
    main("professional");
    assert!(score(last) > score(first));
    main("beginner");
    assert!(score(last) < score(first));
    // Not critiqued in this style.
    main("amateur");
    assert_eq!((score(first), score(last)), (None, None));
    main("professional");
    assert!(score(last) > score(first));
}

#[test]
fn counts_the_photos_a_rule_matches_without_the_rejects() {
    let (_world, api, ids) = super::background::tests::setup(
        &[0, 1000, 2000, 3000, 4000],
        crate::settings::CriticIntensity::Full,
    );
    let changes: Vec<Value> = [
        json!({ "flag": "pick", "rating": 5 }),
        json!({ "flag": "pick" }),
        json!({ "rating": 3 }),
        json!({ "flag": "reject", "rating": 5 }),
    ]
    .into_iter()
    .zip(&ids)
    .map(|(mut change, id)| {
        change["photo_id"] = json!(id.0);
        change
    })
    .collect();
    api.call("set_decisions", json!({ "changes": changes }))
        .unwrap();
    let picked = json!({ "kind": "flag", "flag": "picked" });
    let stars = |min: u8| json!({ "kind": "rating", "min": min });
    // (groups, photos)
    let cases = [
        (json!([]), 4),
        (json!([{ "all": [picked] }]), 2),
        (json!([{ "all": [stars(3)] }]), 2),
        (json!([{ "all": [picked, stars(3)] }]), 1),
        (json!([{ "all": [picked] }, { "all": [stars(3)] }]), 3),
        (json!([{ "all": [{ "kind": "camera", "name": "z8" }] }]), 0),
    ];
    for (any, photos) in cases {
        let count = api
            .call("count_rule_photos", json!({ "photos": { "any": any } }))
            .unwrap();
        assert_eq!(count, json!({ "photos": photos, "total": 4 }), "{any}");
    }
}
