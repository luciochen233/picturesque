use std::path::PathBuf;

use picturesque_core::media::MediaFormat;
use picturesque_core::metadata::{Camera, CaptureMetadata, Exposure};
use picturesque_core::photo::{Asset, Photo, PhotoAssets, PhotoId};

use super::{smallest_f_number, user_prompt, widest_aperture};
use crate::settings::CriticPreset;
use crate::testing::fake_hash;

fn photo(lens: Option<&str>, f_number: Option<f32>) -> Photo {
    Photo {
        id: PhotoId(1),
        metadata: CaptureMetadata {
            camera: Some(Camera::new("Canon", "Canon EOS R5")),
            lens: lens.map(str::to_owned),
            exposure: Exposure {
                f_number,
                ..Default::default()
            },
            ..Default::default()
        },
        assets: PhotoAssets::new(vec![Asset {
            format: MediaFormat::Raw,
            path: PathBuf::from("a.CR3"),
            size: 1,
            hash: fake_hash(b"x"),
        }])
        .unwrap(),
    }
}

#[test]
fn backup_is_asked_without_the_camera_the_settings_or_the_format() {
    assert_eq!(
        user_prompt(CriticPreset::Backup, &photo(Some("50mm F1.8"), Some(1.8))),
        "How much is this photo worth keeping?"
    );
}

#[test]
fn the_shot_data_say_how_far_the_lens_opens() {
    // (lens, aperture used, what is said)
    let cases = [
        (
            Some("NIKKOR Z 24-120mm f/4 S"),
            4.0,
            "f/4 (wide open, the lens goes no wider)",
        ),
        (
            Some("NIKKOR Z 24-120mm f/4 S"),
            8.0,
            "f/8 (the lens opens to f/4)",
        ),
        (Some("RF50mm F1.8 STM"), 1.4, "f/1.4"),
        (Some("18-55mm F3.5-5.6"), 5.6, "f/5.6"),
        (None, 2.8, "f/2.8"),
    ];
    for (lens, used, want) in cases {
        for style in [
            CriticPreset::Professional,
            CriticPreset::Amateur,
            CriticPreset::Beginner,
        ] {
            let prompt = user_prompt(style, &photo(lens, Some(used)));
            assert!(
                prompt.contains(&format!("Shot data: {want}. ")),
                "{lens:?}: {prompt}"
            );
        }
    }
}

#[test]
fn reads_the_widest_aperture_from_lens_names() {
    // (lens name, widest aperture)
    let cases = [
        ("NIKKOR Z 24-120mm f/4 S", Some(4.0)),
        ("FE 35mm F1.8", Some(1.8)),
        ("EF50mm f/1.8 STM", Some(1.8)),
        ("RF24-105mm F4 L IS USM", Some(4.0)),
        ("AF-S NIKKOR 70-200mm f/2.8G", Some(2.8)),
        (
            "iPhone 15 Pro back triple camera 6.765mm f/1.78",
            Some(1.78),
        ),
        // Depends on the zoom.
        ("18-55mm F3.5-5.6", None),
        ("28-75mm f/2.8–4", None),
        // No aperture in the name.
        ("EF50mm", None),
        ("XF 23mm", None),
        ("AF 50", None),
        ("f/", None),
        ("F 0", None),
        ("", None),
        ("镜头 f/2", Some(2.0)),
    ];
    for (lens, want) in cases {
        assert_eq!(widest_aperture(lens), want, "{lens}");
    }
}

#[test]
fn a_range_gives_its_smallest_f_number() {
    let cases = [
        ("18-55mm F3.5-5.6", Some(3.5)),
        ("28-75mm f/2.8–4", Some(2.8)),
        ("NIKKOR Z 24-120mm f/4 S", Some(4.0)),
        ("EF50mm", None),
    ];
    for (lens, want) in cases {
        assert_eq!(smallest_f_number(lens), want, "{lens}");
    }
}
