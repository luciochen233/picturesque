//! Several styles at once, each for the photos its rule matches.

use picturesque_core::photo::PhotoId;
use serde_json::{Value, json};

use super::tests::{REPLY, critic_json, set_critic, setup};
use super::*;
use crate::api::Api;
use crate::critic::stored_as;
use crate::ports::catalog::PhotoCatalog;
use crate::ports::events::AppEvent;
use crate::settings::CriticPreset::{Amateur, Backup, Beginner, Professional};
use crate::testing::TestWorld;

/// Turns on these styles with their rules (`any`); the first is the main
/// one.
fn run_styles(api: &Api, styles: &[(CriticPreset, Value)]) {
    let mut critic = critic_json(true, true, "full", Value::Null);
    critic["preset"] = json!(styles[0].0);
    critic["styles"] = styles
        .iter()
        .map(|(style, any)| json!({ "style": style, "run": true, "photos": { "any": any } }))
        .collect();
    set_critic(api, critic);
}

fn every_photo() -> Value {
    json!([])
}

fn picked() -> Value {
    json!([{ "all": [{ "kind": "flag", "flag": "picked" }] }])
}

fn decide(api: &Api, id: PhotoId, decision: Value) {
    let mut change = decision;
    change["photo_id"] = json!(id.0);
    api.call("set_decisions", json!({ "changes": [change] }))
        .unwrap();
}

/// Steps until finished; what was critiqued, in order.
fn run_all(api: &Api) -> Vec<(PhotoId, CriticPreset)> {
    let mut done = Vec::new();
    for _ in 0..50 {
        match api.background_critic().step().unwrap() {
            Step::Critiqued(id, style) => done.push((id, style)),
            Step::Finished => return done,
            other => panic!("unexpected {other:?}"),
        }
    }
    panic!("never finished");
}

/// (critiqued, stale, missing, total)
fn counts(api: &Api) -> (usize, usize, usize, usize) {
    let s = api.background_critic().status().unwrap();
    (s.critiqued, s.stale, s.missing, s.total)
}

/// Stores a critique written by another model.
fn store_old(world: &TestWorld, id: PhotoId, style: CriticPreset) {
    let old = json!({ "model": "other", "rubric": "x",
                      "critique": { "rating": 5.0, "summary": "Old." } });
    world
        .catalog
        .store_analysis(id, stored_as(style), &old)
        .unwrap();
}

#[test]
fn goes_style_by_style_within_a_tier_after_the_photos_on_screen() {
    let (world, api, ids) = setup(&[0, 1000, 2000, 3000], CriticIntensity::Full);
    let [old, screen, new, pick] = ids[..] else {
        panic!("four photos");
    };
    decide(&api, pick, json!({ "flag": "pick" }));
    // The main style comes first, then the order of `ALL`, whatever the
    // order they are given in.
    run_styles(
        &api,
        &[
            (Beginner, every_photo()),
            (Backup, every_photo()),
            (Professional, picked()),
        ],
    );
    // Outdated ones wait for every missing one, on screen and off.
    store_old(&world, screen, Beginner);
    store_old(&world, pick, Beginner);
    api.background_critic().prioritize(&[screen]);

    assert_eq!(
        run_all(&api),
        [
            // On screen, in all its styles.
            (screen, Backup),
            (screen, Beginner),
            // Picks first; the main style's is outdated.
            (pick, Professional),
            (pick, Backup),
            // The other photos, newest first.
            (new, Beginner),
            (old, Beginner),
            (new, Backup),
            (old, Backup),
            (pick, Beginner),
        ]
    );
}

#[test]
fn what_is_on_screen_now_comes_before_what_was() {
    let (_world, api, ids) = setup(&[0, 1000, 2000, 3000], CriticIntensity::Full);
    let [a, b, c, d] = ids[..] else {
        panic!("four photos");
    };
    run_styles(
        &api,
        &[(Professional, every_photo()), (Backup, every_photo())],
    );
    api.background_critic().prioritize(&[a, c]);
    // Scrolled on; `a` is still there.
    api.background_critic().prioritize(&[a, b]);
    assert_eq!(
        run_all(&api),
        [
            // Style by style among the photos shown together.
            (b, Professional),
            (a, Professional),
            (b, Backup),
            (a, Backup),
            (c, Professional),
            (c, Backup),
            (d, Professional),
            (d, Backup),
        ]
    );
}

#[test]
fn counts_critiques_and_says_how_far_each_style_is() {
    let (world, api, ids) = setup(&[0, 1000, 2000, 3000], CriticIntensity::Full);
    decide(&api, ids[0], json!({ "flag": "pick" }));
    decide(&api, ids[3], json!({ "flag": "reject" }));
    run_styles(&api, &[(Amateur, every_photo()), (Backup, picked())]);
    store_old(&world, ids[1], Amateur);
    // Neither a style that does not run nor a photo outside the rule.
    store_old(&world, ids[1], Professional);
    store_old(&world, ids[1], Backup);

    let status = api.background_critic().status().unwrap();
    let style = |style, critiqued, stale, missing, total| StyleProgress {
        style,
        critiqued,
        stale,
        missing,
        total,
    };
    assert_eq!(
        status.styles,
        [style(Amateur, 0, 1, 2, 3), style(Backup, 0, 0, 1, 1)]
    );
    assert_eq!(counts(&api), (0, 1, 3, 4));

    assert_eq!(run_all(&api).len(), 4);
    let status = api.background_critic().status().unwrap();
    assert_eq!(
        status.styles,
        [style(Amateur, 3, 0, 0, 3), style(Backup, 1, 0, 0, 1)]
    );
    assert_eq!(counts(&api), (4, 0, 0, 4));

    // Off: nothing is covered.
    set_critic(&api, critic_json(true, false, "full", Value::Null));
    assert_eq!(counts(&api), (0, 0, 0, 0));
    assert!(api.background_critic().status().unwrap().styles.is_empty());
}

#[test]
fn a_failed_critique_skips_only_that_style_of_the_photo() {
    let (world, api, ids) = setup(&[0], CriticIntensity::Full);
    run_styles(
        &api,
        &[(Professional, every_photo()), (Backup, every_photo())],
    );
    // A photo on screen does not wait for the style that fails either.
    api.background_critic().prioritize(&ids);
    *world.critic.reply.lock().unwrap() = "I cannot say.".into();
    assert!(matches!(
        api.background_critic().step().unwrap(),
        Step::Failed(id, Professional, _) if id == ids[0]
    ));
    *world.critic.reply.lock().unwrap() = REPLY.into();
    assert_eq!(run_all(&api), [(ids[0], Backup)]);
    let status = api.background_critic().status().unwrap();
    assert_eq!((status.failed, status.missing), (1, 1));

    // Written on request, it is not a failed one any more.
    api.call("critique_photo", json!({ "photo_id": ids[0].0 }))
        .unwrap();
    let status = api.background_critic().status().unwrap();
    assert_eq!((status.failed, status.missing), (0, 0));
}

#[test]
fn notices_what_changes_the_rules_matches_while_it_runs() {
    let (world, api, ids) = setup(&[0, 5, 1000], CriticIntensity::Full);
    let [first, second, single] = ids[..] else {
        panic!("three photos");
    };
    let step = || api.background_critic().step().unwrap();
    let any = json!([
        { "all": [{ "kind": "flag", "flag": "picked" }] },
        { "all": [{ "kind": "rating", "min": 4 }] },
    ]);
    run_styles(&api, &[(Professional, any)]);
    assert_eq!(step(), Step::Finished);
    decide(&api, single, json!({ "flag": "pick" }));
    assert_eq!(step(), Step::Critiqued(single, Professional));
    decide(&api, first, json!({ "rating": 3 }));
    assert_eq!(step(), Step::Finished);
    decide(&api, first, json!({ "rating": 4 }));
    assert_eq!(step(), Step::Critiqued(first, Professional));
    assert_eq!(counts(&api), (2, 0, 0, 2));

    // Out of the rule: kept, but neither counted nor redone.
    store_old(&world, single, Professional);
    decide(&api, single, json!({ "flag": "unflagged" }));
    assert_eq!(step(), Step::Finished);
    assert_eq!(counts(&api), (1, 0, 0, 1));
    let kept = api
        .call("get_critiques", json!({ "photo_id": single.0 }))
        .unwrap();
    assert_eq!(kept[0]["summary"], "Old.");
    // The interface hears of the new counts although nothing was written.
    let events = world.events.0.lock().unwrap().clone();
    let last = events.iter().rev().find_map(|e| match e {
        AppEvent::BackgroundCritiqueProgress(s) => Some(s.total),
        _ => None,
    });
    assert_eq!(last, Some(1));

    // The best of a series.
    let best = json!([{ "all": [{ "kind": "best" }] }]);
    run_styles(&api, &[(Amateur, best), (Backup, every_photo())]);
    api.recompute_series().unwrap();
    for id in [first, second] {
        api.call("choose_best", json!({ "photo_id": id.0, "best": true }))
            .unwrap();
        let total = api.background_critic().status().unwrap().styles[0].total;
        assert_eq!(total, 2);
        let done = run_all(&api);
        assert!(done.contains(&(id, Amateur)), "{id:?}: {done:?}");
    }
}
