use picturesque_core::metadata::{CaptureMetadata, Exposure};

use super::{lens_can, numbers_before, tip_fits};

fn shot(f: f32, mm: f32, iso: u32) -> Exposure {
    Exposure {
        iso: Some(iso),
        f_number: Some(f),
        exposure_time: None,
        focal_length_mm: Some(mm),
    }
}

#[test]
fn tips_that_contradict_the_shot_are_dropped() {
    let wide = shot(4.0, 12.0, 100);
    // (shot, tip, kept)
    let cases = [
        // The reported tip: same aperture and focal length, wrong effect.
        (
            wide,
            "Use f/4.0 at 12mm — a good choice, but consider f/5.6 for a slightly shallower depth of field.",
            false,
        ),
        // The value already used.
        (wide, "Use f/4 for the sharpest result.", false),
        (wide, "Try shooting at 12 mm for more drama.", false),
        (wide, "Use ISO 100 to keep the noise low.", false),
        // A larger f-number does not give a shallower depth of field.
        (
            wide,
            "Stop down to f/8 for a shallower depth of field.",
            false,
        ),
        // A smaller one does not give more.
        (wide, "Open up to f/2.8 for more depth of field.", false),
        (wide, "A wider aperture gives more depth of field.", false),
        (
            wide,
            "A smaller aperture gives a shallower depth of field.",
            false,
        ),
        // Correct advice stays.
        (
            wide,
            "Use f/8 for more depth of field, the whole scene sharp.",
            true,
        ),
        (
            wide,
            "Open up to f/2.8 for a shallower depth of field.",
            true,
        ),
        (
            wide,
            "Raise the ISO to 400 and use 1/500 s to freeze the waves.",
            true,
        ),
        (wide, "Put the horizon on the lower third.", true),
        (wide, "Keep f/4 and focus on the sign.", true),
        // Other lengths and numbers are not mistaken for the shot's.
        (wide, "Zoom to 24 mm to leave out the parked cars.", true),
        (
            shot(1.8, 50.0, 3200),
            "Use ISO 1600 to cut the noise.",
            true,
        ),
        (shot(1.8, 50.0, 3200), "Use f/1.8 and a tripod.", false),
        // A higher ISO does not take noise away; a lower one does.
        (
            wide,
            "Increase ISO to 800 for better low-light performance without noise.",
            false,
        ),
        (wide, "Use a higher ISO to reduce noise.", false),
        (
            wide,
            "Raise the ISO to 800, at the cost of some noise.",
            true,
        ),
        (
            shot(4.0, 24.0, 3200),
            "Lower the ISO to 800 for less noise.",
            true,
        ),
    ];
    for (exposure, tip, kept) in cases {
        assert_eq!(tip_fits(tip, &exposure), kept, "{tip}");
    }
}

#[test]
fn without_shot_data_only_the_wording_is_checked() {
    let none = Exposure::default();
    assert!(tip_fits("Use f/4 at 12 mm.", &none));
    assert!(tip_fits(
        "Open up to f/2.8 for a shallower depth of field.",
        &none
    ));
    // Self-contradictory whatever the shot.
    assert!(!tip_fits(
        "A wider aperture gives more depth of field.",
        &none
    ));
    assert!(!tip_fits(
        "Stop down to f/8 for a shallower depth of field.",
        &none
    ));
}

#[test]
fn a_blurred_background_is_not_advised_for_scenes_that_need_their_surroundings() {
    let critique = |scene: &str| -> super::Critique {
        serde_json::from_value(serde_json::json!({
            "summary": "A lake under a clear sky.", "rating": 6, "scene": scene,
            "camera_tips": [
                "Use f/2.8 for a shallower depth of field.",
                "Use a wider aperture to blur the background.",
                "Use f/11 so the whole lake is sharp.",
                "Raise the shutter speed to 1/500 s."
            ],
            "improvements": ["Isolate the peak with bokeh.", "Put the horizon on a third."]
        }))
        .unwrap()
    };
    let at_f56 = CaptureMetadata {
        exposure: shot(5.6, 24.0, 100),
        ..Default::default()
    };
    // (scene, camera tips kept, improvements kept)
    let cases = [
        ("landscape", 2, 1),
        ("architecture", 2, 1),
        ("street", 2, 1),
        // Where blur suits the subject, the tips stay.
        ("portrait", 4, 2),
        ("macro", 4, 2),
        ("other", 4, 2),
    ];
    for (scene, tips, improvements) in cases {
        let mut c = critique(scene);
        c.check_against(&at_f56);
        assert_eq!(c.camera_tips.len(), tips, "{scene}");
        assert_eq!(c.improvements.len(), improvements, "{scene}");
    }
    // An unknown scene is not a failed reply and changes nothing.
    let mut c = critique("seascape");
    assert_eq!(c.scene, None);
    c.check_against(&at_f56);
    assert_eq!(c.camera_tips.len(), 4);
}

#[test]
fn a_new_shot_is_not_an_edit() {
    // (step, kept)
    let cases = [
        ("Crop the right edge to remove the lamp.", true),
        ("Lower the highlights in the window.", true),
        ("Apply noise reduction to the dark wall.", true),
        ("Re-shoot with a faster shutter speed.", false),
        ("Use a wider aperture to blur the background.", false),
        ("Try f/8 for more depth.", false),
        ("Use a tripod.", false),
        // A crop only takes away.
        ("Crop the right edge to include the hand.", false),
    ];
    for (step, kept) in cases {
        let mut c: super::Critique = serde_json::from_value(serde_json::json!({
            "summary": "A room.", "rating": 5, "fix_steps": [step] }))
        .unwrap();
        c.check_against(&CaptureMetadata::default());
        assert_eq!(c.fix_steps.len(), usize::from(kept), "{step}");
    }
}

#[test]
fn tips_name_only_apertures_the_lens_has() {
    // (tip, widest aperture of the lens, kept)
    let cases = [
        (
            "Open up to f/2.8 for a softer background.",
            Some(4.0),
            false,
        ),
        ("Use f/1.8, or f/5.6 for a group.", Some(4.0), false),
        ("Use f/4 for a softer background.", Some(4.0), true),
        ("Stop down to f/8.", Some(4.0), true),
        ("Open up to f/2.8.", Some(1.8), true),
        // The name of the lens says nothing about it.
        ("Open up to f/2.8.", None, true),
        // About another lens.
        ("Try a prime at f/1.8 for this light.", Some(4.0), true),
        ("An f/2.8 lens would blur the crowd.", Some(4.0), true),
        ("Step to the left.", Some(4.0), true),
    ];
    for (tip, widest, kept) in cases {
        assert_eq!(lens_can(tip, widest), kept, "{tip}");
    }
}

#[test]
fn the_lens_is_read_from_the_photo() {
    // (lens, camera tips left of "f/2.8" and "f/4")
    let cases = [
        ("NIKKOR Z 24-120mm f/4 S", 1),
        ("18-55mm F3.5-5.6", 1),
        ("NIKKOR Z 24-70mm f/2.8 S", 2),
        ("EF50mm", 2),
    ];
    for (lens, left) in cases {
        let mut c: super::Critique = serde_json::from_value(serde_json::json!({
            "summary": "A room.", "rating": 5,
            "camera_tips": ["Open up to f/2.8.", "Open up to f/4."] }))
        .unwrap();
        c.check_against(&CaptureMetadata {
            lens: Some(lens.into()),
            ..Default::default()
        });
        assert_eq!(c.camera_tips.len(), left, "{lens}");
    }
}

#[test]
fn a_lower_iso_does_not_help_in_low_light() {
    let at_1250 = shot(4.0, 24.0, 1250);
    // (tip, kept)
    let cases = [
        ("Set ISO to 800 for better low-light performance.", false),
        ("Increase ISO to 800 for a brighter picture.", false),
        ("ISO 800 allows a faster shutter speed.", false),
        ("Increase ISO to 2500 to freeze her hands at 1/250 s.", true),
        ("Raise the ISO to 3200 in this low light.", true),
        ("Use ISO 400 for a cleaner picture.", true),
        ("Use ISO 400 to keep the dark wall clean.", true),
        ("Raise the ISO for a faster shutter speed.", true),
        ("Use a flash in low light.", true),
    ];
    for (tip, kept) in cases {
        assert_eq!(tip_fits(tip, &at_1250), kept, "{tip}");
    }
    // A photo that does not say its ISO contradicts nothing.
    let unknown = Exposure::default();
    assert!(tip_fits("Set ISO to 800 in low light.", &unknown));
}

#[test]
fn a_larger_f_number_does_not_calm_the_background() {
    let at_f4 = shot(4.0, 24.0, 1250);
    // (tip, kept)
    let cases = [
        ("Use f/5.6 or f/8 to reduce background clutter.", false),
        (
            "Use f/5.6 instead of f/4 for less background clutter.",
            false,
        ),
        (
            "Use f/5.6 instead of f/4 to keep both faces sharp, with less background blur.",
            true,
        ),
        (
            "Use f/5.6 or f/8 for a deeper depth of field, not f/4.",
            true,
        ),
        ("Open up to f/2.8 for more background blur than f/4.", true),
        ("Step closer to reduce background clutter.", true),
    ];
    for (tip, kept) in cases {
        assert_eq!(tip_fits(tip, &at_f4), kept, "{tip}");
    }
}

#[test]
fn slight_softness_is_not_believed() {
    // (weaknesses, how many are left, whether missed focus stays)
    let cases: [(&[&str], usize, bool); 5] = [
        (
            &[
                "The man's face is slightly soft, indicating missed focus.",
                "Cups clutter the table.",
            ],
            1,
            false,
        ),
        (
            &["His eyes are Slightly out of focus.", "The dog is blurred."],
            1,
            true,
        ),
        // Plainly said, it stays.
        (&["The dog's face is blurred, the sofa is sharp."], 1, true),
        (&["Soft light flattens the cake."], 1, true),
        (&["Cups clutter the table."], 1, true),
    ];
    for (weaknesses, left, missed) in cases {
        let mut c: super::Critique = serde_json::from_value(serde_json::json!({
            "summary": "A room.", "rating": 5, "weaknesses": weaknesses,
            "issues": ["missed_focus", "busy_background"] }))
        .unwrap();
        c.check_against(&CaptureMetadata::default());
        assert_eq!(c.weaknesses.len(), left, "{weaknesses:?}");
        assert_eq!(
            c.issues.contains(&super::Issue::MissedFocus),
            missed,
            "{weaknesses:?}"
        );
        assert!(c.issues.contains(&super::Issue::BusyBackground));
    }
}

#[test]
fn an_off_centre_subject_alone_is_no_flaw() {
    // (weakness, kept, whether its kind stays)
    let cases = [
        (
            "Subject placement is off-center, with the hands pulled to the right.",
            false,
            false,
        ),
        (
            "The couple is slightly off-centre, pulling the eye to the cake.",
            false,
            false,
        ),
        // Something is lost by it.
        (
            "The couple is off-center, with her body cut off by the frame.",
            true,
            true,
        ),
        (
            "The dog is off-center and the hand blocks its head.",
            true,
            true,
        ),
        (
            "The composition is unbalanced by the empty wall.",
            true,
            true,
        ),
    ];
    for (weakness, kept, kind) in cases {
        let mut c: super::Critique = serde_json::from_value(serde_json::json!({
            "summary": "A room.", "rating": 5,
            "weaknesses": [weakness, "Cups clutter the table."],
            "issues": ["subject_placement", "busy_background"] }))
        .unwrap();
        c.check_against(&CaptureMetadata::default());
        assert_eq!(c.weaknesses.len(), 1 + usize::from(kept), "{weakness}");
        assert_eq!(
            c.issues.contains(&super::Issue::SubjectPlacement),
            kind,
            "{weakness}"
        );
        assert!(c.issues.contains(&super::Issue::BusyBackground));
    }
}

#[test]
fn reads_values_beside_characters_of_several_bytes() {
    for (text, want) in [
        ("use 24–70mm", vec![70.0]),
        ("use “50mm”", vec![50.0]),
        ("用 35 mm", vec![35.0]),
        ("用35mm", vec![35.0]),
        ("a few mm", vec![]),
    ] {
        assert_eq!(numbers_before(text, "mm"), want, "{text}");
    }
}
