//! Smart grouping: a series ends where the rhythm of the shooting and the
//! content of the photos say so, not after a fixed pause (ADR-0023).

use super::SeriesEdit;
use super::group::GroupSettings;
use super::manual::{manual_groups, whole, without_manual};
use super::rhythm::Timeline;
use super::tree::{Edits, Group, SeriesFacts, sort_groups};

/// How far [`SmartSettings::tightness`] moves the balance (log-odds) at
/// its ends.
const TIGHTNESS_RANGE: f32 = 2.0;

/// Limits of smart grouping.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SmartSettings {
    /// Boundaries no likeness bridges: the longest pause and the farthest
    /// move within a series.
    pub limits: GroupSettings,
    /// 0 makes few large series, 100 many small ones; 50 is neutral.
    pub tightness: u32,
}

impl Default for SmartSettings {
    fn default() -> Self {
        Self {
            limits: GroupSettings::default(),
            tightness: 50,
        }
    }
}

/// Groups photos into series of at least two, each a single `Leaf`
/// (`super::Leaf`) in capture order, ordered by first photo; undated photos
/// are only in series the user made. `Split` and `Join` corrections win
/// over the scores. The result does not depend on the order of `photos`.
///
/// The likeliness of a series is what the photos themselves say: neither
/// corrections nor `tightness` raise or lower it.
pub fn build_smart(
    photos: &[SeriesFacts<'_>],
    edits: &Edits,
    settings: SmartSettings,
) -> Vec<Group> {
    let timeline = Timeline::new(photos, settings.limits);
    let ease = (50.0 - settings.tightness.min(100) as f32) / 50.0 * TIGHTNESS_RANGE;
    let mut series: Vec<Vec<&SeriesFacts>> = Vec::new();
    for (i, &shot) in timeline.shots().iter().enumerate() {
        let joins = i > 0
            && match edits.group.get(&shot.input.id) {
                Some(SeriesEdit::Split) => false,
                Some(SeriesEdit::Join) => true,
                None => timeline.link_before(i).is_some_and(|z| z + ease >= 0.0),
            };
        match series.last_mut() {
            Some(current) if joins => current.push(shot),
            _ => series.push(vec![shot]),
        }
    }
    series.retain(|members| members.len() >= 2);
    let mut groups: Vec<Group> = without_manual(series, &edits.manual)
        .iter()
        .map(|members| whole(members, &timeline))
        .collect();
    groups.extend(manual_groups(photos, &edits.manual, &timeline));
    sort_groups(&mut groups, photos);
    groups
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::metadata::GeoPoint;
    use crate::photo::PhotoId;
    use crate::series::tree::EditLevel;
    use crate::series::tree::test_support::{shot_at, with_look};

    /// (milliseconds, scene, bits off the scene's look), ids from 1.
    fn shoot(shots: &[(i64, u64, u32)]) -> Vec<SeriesFacts<'static>> {
        shots
            .iter()
            .enumerate()
            .map(|(i, &(ms, scene, bits))| with_look(shot_at(i as i64 + 1, ms), scene, bits))
            .collect()
    }

    fn ids(groups: &[Group]) -> Vec<Vec<i64>> {
        groups
            .iter()
            .map(|g| g.photos().map(|p| p.0).collect())
            .collect()
    }

    fn run(photos: &[SeriesFacts], edits: &Edits, tightness: u32) -> Vec<Vec<i64>> {
        let settings = SmartSettings {
            tightness,
            ..SmartSettings::default()
        };
        ids(&build_smart(photos, edits, settings))
    }

    /// Three bursts of one scene 4 s apart, then another scene at the pace
    /// of a burst.
    fn bursts() -> Vec<SeriesFacts<'static>> {
        shoot(&[
            (0, 1, 0),
            (100, 1, 1),
            (200, 1, 2),
            (4_200, 1, 8),
            (4_300, 1, 9),
            (4_400, 1, 9),
            (8_400, 1, 16),
            (8_500, 1, 17),
            (9_500, 2, 0),
            (9_600, 2, 1),
        ])
    }

    #[test]
    fn rhythm_and_content_make_the_series() {
        assert_eq!(
            run(&bursts(), &Edits::default(), 50),
            [vec![1, 2, 3], vec![4, 5, 6], vec![7, 8], vec![9, 10]]
        );
        // The same pauses, but everything looks the same: one situation.
        let same: Vec<_> = bursts().iter().map(|p| with_look(*p, 1, 0)).collect();
        let calm = shoot(&[(0, 1, 0), (2_000, 1, 1), (5_000, 1, 0), (7_000, 1, 2)]);
        assert_eq!(run(&calm, &Edits::default(), 50), [vec![1, 2, 3, 4]]);
        assert!(run(&same, &Edits::default(), 50).len() < 4);
    }

    #[test]
    fn every_series_has_one_leaf_and_a_likeliness() {
        let groups = build_smart(&bursts(), &Edits::default(), SmartSettings::default());
        for g in &groups {
            assert_eq!(g.leaves.len(), 1);
            assert_eq!(g.leaves[0].id, g.id);
            assert_eq!((g.leaves[0].pose, g.leaves[0].view), (None, 1));
            assert!(g.likeliness.unwrap() > 0.5);
            assert!(!g.edited);
        }
    }

    #[test]
    fn tightness_moves_between_few_and_many_series() {
        let photos = bursts();
        let counts: Vec<usize> = [0, 25, 50, 75, 100]
            .iter()
            .map(|t| {
                // Singles count as series of their own here.
                let series = run(&photos, &Edits::default(), *t);
                series.len() + photos.len() - series.iter().map(Vec::len).sum::<usize>()
            })
            .collect();
        assert!(counts.is_sorted(), "{counts:?}");
        assert!(
            counts[0] < counts[2] && counts[2] <= counts[4],
            "{counts:?}"
        );
        // The likeliness stays what the photos say.
        let at = |tightness| {
            build_smart(
                &photos,
                &Edits::default(),
                SmartSettings {
                    tightness,
                    ..SmartSettings::default()
                },
            )
        };
        assert_eq!(at(50)[0].likeliness, at(60)[0].likeliness);
        assert!(at(0)[0].likeliness < at(50)[0].likeliness);
    }

    #[test]
    fn long_pauses_and_jumps_in_place_always_separate() {
        let mut photos = shoot(&[(0, 1, 0), (1_000, 1, 0), (2_000, 1, 0), (3_000, 1, 0)]);
        assert_eq!(run(&photos, &Edits::default(), 0), [vec![1, 2, 3, 4]]);
        let far = |lat| GeoPoint::new(lat, -9.1393);
        for (p, lat) in photos.iter_mut().zip([38.72, 38.72, 38.76, 38.76]) {
            p.gps = far(lat);
        }
        assert_eq!(run(&photos, &Edits::default(), 0), [vec![1, 2], vec![3, 4]]);
        let photos = shoot(&[(0, 1, 0), (1_000, 1, 0), (700_000, 1, 0), (701_000, 1, 0)]);
        assert_eq!(run(&photos, &Edits::default(), 0), [vec![1, 2], vec![3, 4]]);
    }

    #[test]
    fn corrections_win_over_scores_and_limits() {
        let photos = shoot(&[(0, 1, 0), (100, 1, 0), (200, 1, 0), (900_000, 5, 0)]);
        let mut edits = Edits::default();
        edits.set(EditLevel::Group, PhotoId(2), SeriesEdit::Split);
        edits.set(EditLevel::Group, PhotoId(4), SeriesEdit::Join);
        let groups = build_smart(&photos, &edits, SmartSettings::default());
        assert_eq!(ids(&groups), [vec![2, 3, 4]]);
        // The joined stranger still reads as unlikely.
        assert!(groups[0].likeliness.unwrap() < 0.5);
    }

    #[test]
    fn manual_series_leave_the_others_as_they_were() {
        let photos = bursts();
        let mut edits = Edits::default();
        let automatic = build_smart(&photos, &edits, SmartSettings::default());
        // The first and the last series merged; the second photo of the
        // third one taken out on its own.
        for id in [1, 2, 3, 9, 10] {
            edits.manual.insert(PhotoId(id), 1);
        }
        edits.manual.insert(PhotoId(5), 2);
        let groups = build_smart(&photos, &edits, SmartSettings::default());
        assert_eq!(ids(&groups), [vec![1, 2, 3, 9, 10], vec![7, 8]]);
        assert_eq!(
            groups.iter().map(|g| g.edited).collect::<Vec<_>>(),
            [true, false]
        );
        assert_eq!(groups[1], automatic[2]);
        assert!(groups[0].likeliness.unwrap() < automatic[0].likeliness.unwrap());
    }

    #[test]
    fn photos_without_analysis_are_grouped_by_rhythm_alone() {
        let seconds = [0, 5, 10, 200, 205, 210, 500];
        let photos: Vec<_> = seconds
            .iter()
            .enumerate()
            .map(|(i, s)| shot_at(i as i64 + 1, s * 1_000))
            .collect();
        assert_eq!(
            run(&photos, &Edits::default(), 50),
            [vec![1, 2, 3], vec![4, 5, 6]]
        );
    }

    #[test]
    fn the_result_does_not_depend_on_input_order() {
        let mut photos = bursts();
        let forward = build_smart(&photos, &Edits::default(), SmartSettings::default());
        photos.reverse();
        let backward = build_smart(&photos, &Edits::default(), SmartSettings::default());
        assert_eq!(forward, backward);
        assert!(build_smart(&[], &Edits::default(), SmartSettings::default()).is_empty());
    }
}

/// Performance budget: every change of a decision or an analysis regroups
/// the whole library.
#[cfg(test)]
mod budget {
    use super::*;
    use crate::clip::Embedding;
    use crate::series::tree::test_support::{shot_at, with_look};

    #[test]
    fn ten_thousand_photos_with_embeddings_group_quickly() {
        let looks: Vec<Embedding> = (0..10_000u32)
            .map(|i| {
                let values: Vec<f32> = (0..512u32)
                    .map(|k| ((k * 31 + i / 10 * 7) % 97) as f32 + ((k * 7 + i) % 13) as f32)
                    .collect();
                Embedding::new(&values).unwrap()
            })
            .collect();
        let photos: Vec<_> = looks
            .iter()
            .enumerate()
            .map(|(i, e)| {
                let i = i as i64;
                let mut p = with_look(shot_at(i, i * 150 + i / 10 * 4_000), i as u64 / 10, 0);
                p.input.embedding = Some(e);
                p
            })
            .collect();
        // Best of three runs: shared CI machines pause processes at random.
        let elapsed = (0..3)
            .map(|_| {
                let start = std::time::Instant::now();
                let groups = build_smart(&photos, &Edits::default(), SmartSettings::default());
                assert_eq!(groups.len(), 1_000);
                start.elapsed()
            })
            .min()
            .unwrap_or_default();
        // Unoptimized on a laptop this takes about 1.2 s (optimized: 60 ms).
        // The budget catches large regressions, not noise.
        assert!(elapsed.as_secs_f32() < 5.0, "{elapsed:?}");
    }
}
