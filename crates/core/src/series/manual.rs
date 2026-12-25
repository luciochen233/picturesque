//! Series the user made by merging and splitting: which photos they hold,
//! and how they stay out of the automatic grouping.

use std::collections::{BTreeMap, HashMap};

use super::exposure::settings_tag;
use super::rhythm::Timeline;
use super::subject::Subject;
use super::tree::{Group, Leaf, SeriesFacts};
use crate::photo::PhotoId;

/// Which hand-made series a photo is in. Keys only tell series apart.
pub type Assignments = HashMap<PhotoId, i64>;

/// The hand-made series of at least two photos, each in capture order.
pub(super) fn manual_groups(
    photos: &[SeriesFacts<'_>],
    manual: &Assignments,
    timeline: &Timeline<'_, '_>,
) -> Vec<Group> {
    let mut by_key: BTreeMap<i64, Vec<&SeriesFacts>> = BTreeMap::new();
    for p in photos {
        if let Some(key) = manual.get(&p.input.id) {
            by_key.entry(*key).or_default().push(p);
        }
    }
    by_key
        .into_values()
        .filter(|members| members.len() >= 2)
        .map(|mut members| {
            members.sort_by_key(|p| p.input.order());
            Group {
                edited: true,
                ..whole(&members, timeline)
            }
        })
        .collect()
}

/// Takes hand-grouped photos out of automatic series (each in capture
/// order). A series is cut where one sat, so what is left on either side is
/// not glued together; remains of one photo are no series.
pub(super) fn without_manual<'a, 'b>(
    series: Vec<Vec<&'b SeriesFacts<'a>>>,
    manual: &Assignments,
) -> Vec<Vec<&'b SeriesFacts<'a>>> {
    if manual.is_empty() {
        return series;
    }
    let is_manual = |p: &&SeriesFacts| manual.contains_key(&p.input.id);
    series
        .into_iter()
        .flat_map(|members| {
            if members.iter().any(is_manual) {
                members
                    .split(is_manual)
                    .filter(|part| part.len() >= 2)
                    .map(<[_]>::to_vec)
                    .collect()
            } else {
                vec![members]
            }
        })
        .collect()
}

/// A series as one leaf, so it has one best photo.
pub(super) fn whole(members: &[&SeriesFacts<'_>], timeline: &Timeline<'_, '_>) -> Group {
    let id = members[0].input.id;
    let tag = settings_tag(&members[0].exposure);
    let same_settings = members.iter().all(|p| settings_tag(&p.exposure) == tag);
    Group {
        id,
        leaves: vec![Leaf {
            id,
            subject: main_subject(members),
            pose: None,
            view: 1,
            tag: if same_settings { tag } else { String::new() },
            members: members.iter().map(|p| p.input.id).collect(),
        }],
        likeliness: timeline.likeliness(members),
        edited: false,
    }
}

/// What most of the photos show; in a tie, what shows first.
fn main_subject(members: &[&SeriesFacts<'_>]) -> Subject {
    let count = |s: Subject| members.iter().filter(|p| p.subject == s).count();
    let mut main = members[0].subject;
    for p in members {
        if p.subject != main && count(p.subject) > count(main) {
            main = p.subject;
        }
    }
    main
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::metadata::Exposure;
    use crate::series::group::GroupSettings;
    use crate::series::tree::test_support::{facts_at, shot_at};

    fn assigned(pairs: &[(i64, i64)]) -> Assignments {
        pairs.iter().map(|(id, key)| (PhotoId(*id), *key)).collect()
    }

    fn ids(members: &[&SeriesFacts]) -> Vec<i64> {
        members.iter().map(|p| p.input.id.0).collect()
    }

    #[test]
    fn manual_series_hold_their_photos_in_capture_order_undated_last() {
        let mut photos = vec![
            facts_at(4, 90),
            facts_at(1, 0),
            facts_at(2, 50),
            facts_at(3, 60),
            facts_at(9, 0),
        ];
        photos[4].input.captured = None;
        let timeline = Timeline::new(&photos, GroupSettings::default());
        let groups = manual_groups(
            &photos,
            &assigned(&[(4, 7), (9, 7), (1, 7), (3, 8)]),
            &timeline,
        );
        // Photo 3 is alone under its key: no series.
        assert_eq!(groups.len(), 1);
        let g = &groups[0];
        assert_eq!((g.id, g.edited), (PhotoId(1), true));
        assert_eq!(
            g.photos().collect::<Vec<_>>(),
            [PhotoId(1), PhotoId(4), PhotoId(9)]
        );
        assert!(g.likeliness.is_some());
    }

    #[test]
    fn automatic_series_are_cut_where_a_manual_photo_sat() {
        let photos: Vec<_> = (1..=7).map(|i| facts_at(i, i)).collect();
        let series: Vec<Vec<&SeriesFacts>> =
            vec![photos[..5].iter().collect(), photos[5..].iter().collect()];
        let parts = without_manual(series.clone(), &assigned(&[(3, 1)]));
        assert_eq!(
            parts.iter().map(|p| ids(p)).collect::<Vec<_>>(),
            [vec![1, 2], vec![4, 5], vec![6, 7]]
        );
        let parts = without_manual(series, &assigned(&[(2, 1), (7, 1)]));
        assert_eq!(
            parts.iter().map(|p| ids(p)).collect::<Vec<_>>(),
            [vec![3, 4, 5]]
        );
    }

    #[test]
    fn a_whole_series_takes_the_main_subject_and_shared_settings() {
        let subjects = [Subject::Other, Subject::Animal, Subject::Animal];
        let mut photos: Vec<_> = subjects
            .iter()
            .enumerate()
            .map(|(i, s)| {
                let mut p = shot_at(i as i64 + 1, i as i64 * 100);
                p.subject = *s;
                p.exposure = Exposure {
                    focal_length_mm: Some(50.0),
                    ..Exposure::default()
                };
                p
            })
            .collect();
        let leaf = |photos: &[SeriesFacts], n: usize| {
            let timeline = Timeline::new(photos, GroupSettings::default());
            let members: Vec<_> = photos[..n].iter().collect();
            whole(&members, &timeline).leaves.remove(0)
        };
        assert_eq!(leaf(&photos, 3).subject, Subject::Animal);
        assert_eq!(leaf(&photos, 2).subject, Subject::Other);
        assert_eq!(leaf(&photos, 3).tag, "50mm");
        photos[2].exposure.focal_length_mm = Some(85.0);
        assert_eq!(leaf(&photos, 3).tag, "");
    }
}
