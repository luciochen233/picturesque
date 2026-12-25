//! Where to break a series in two: at the pause or the change of content
//! that separates its photos best.

use super::SeriesInput;

/// Longest series whose photos are all compared with each other; a longer
/// one is searched coarsely first.
const COMPARE_AT_MOST: usize = 240;
/// How much the longest pause counts next to the difference in content
/// (which is rarely above 0.5 within a series).
const PAUSE_WEIGHT: f32 = 0.3;
/// Breaks ties toward the middle.
const MIDDLE_WEIGHT: f32 = 0.01;
/// Pauses less than this many times the usual one say little.
const CLEAR_PAUSE: f32 = 8.0;
const MIN_GAP: f32 = 0.05;

/// The index (from 1) of the photo a second series should start with, for
/// `members` in capture order. The two parts differ most there: photos
/// across the cut are less alike than photos on the same side, and the
/// pause is long. Without anything to compare the longest pause decides,
/// and without pauses the middle. `None` for fewer than two photos.
pub fn smart_cut(members: &[SeriesInput<'_>]) -> Option<usize> {
    let n = members.len();
    if n < 2 {
        return None;
    }
    if n <= COMPARE_AT_MOST {
        return best_cut(members);
    }
    // Every so many photos, then all photos between the two found.
    let at = |i: usize| i * (n - 1) / (COMPARE_AT_MOST - 1);
    let sample: Vec<SeriesInput> = (0..COMPARE_AT_MOST).map(|i| members[at(i)]).collect();
    let coarse = best_cut(&sample)?;
    let (from, to) = (at(coarse - 1), at(coarse));
    Some(from + smart_cut(&members[from..=to])?)
}

fn best_cut(members: &[SeriesInput<'_>]) -> Option<usize> {
    let n = members.len();
    let pauses = pause_terms(members);
    // Sums of differences: over all pairs, and over the pairs on either
    // side of the cut as it moves right.
    let difference = |i: usize, j: usize| difference(&members[i], &members[j]).unwrap_or(0.0);
    let to_earlier: Vec<f32> = (0..n)
        .map(|j| (0..j).map(|i| difference(i, j)).sum())
        .collect();
    let to_later: Vec<f32> = (0..n)
        .map(|i| (i + 1..n).map(|j| difference(i, j)).sum())
        .collect();
    let total: f32 = to_earlier.iter().sum();
    let pairs = |k: usize| (k * k.saturating_sub(1) / 2) as f32;
    let (mut left, mut right) = (0.0f32, total);
    let mut best: Option<(f32, usize)> = None;
    for cut in 1..n {
        left += to_earlier[cut - 1];
        right -= to_later[cut - 1];
        let across = (total - left - right) / (cut * (n - cut)) as f32;
        let same_side = pairs(cut) + pairs(n - cut);
        let within = if same_side > 0.0 {
            (left + right) / same_side
        } else {
            0.0
        };
        let share = cut as f32 / n as f32;
        let balance = (4.0 * share * (1.0 - share)).sqrt();
        let score =
            (across - within) * balance + PAUSE_WEIGHT * pauses[cut - 1] + MIDDLE_WEIGHT * balance;
        if best.is_none_or(|(s, _)| score > s + 1e-6) {
            best = Some((score, cut));
        }
    }
    best.map(|(_, cut)| cut)
}

/// How different two photos are, 0 (the same) to 1; `None` when nothing
/// compares them.
fn difference(a: &SeriesInput<'_>, b: &SeriesInput<'_>) -> Option<f32> {
    let look = match (a.embedding, b.embedding) {
        (Some(x), Some(y)) => Some(((1.0 - x.similarity(y)) / 0.4).clamp(0.0, 1.0)),
        _ => None,
    };
    let hash = match (a.signature, b.signature) {
        (Some(x), Some(y)) => Some((x.distance(&y) as f32 / 32.0).min(1.0)),
        _ => None,
    };
    match (look, hash) {
        (Some(l), Some(h)) => Some(0.6 * l + 0.4 * h),
        (one, other) => one.or(other),
    }
}

/// How long each pause is, 0 (as usual) to 1 (the longest, if that is
/// clearly more than usual). Where the dated photos end counts as the
/// longest.
fn pause_terms(members: &[SeriesInput<'_>]) -> Vec<f32> {
    let logs: Vec<Option<f32>> = members
        .windows(2)
        .map(|w| {
            let gap = w[1].captured? - w[0].captured?;
            Some((gap.num_milliseconds() as f32 / 1000.0).max(MIN_GAP).ln())
        })
        .collect();
    let mut known: Vec<f32> = logs.iter().flatten().copied().collect();
    known.sort_by(f32::total_cmp);
    let usual = known.get(known.len() / 2).copied().unwrap_or(0.0);
    let longest = known.last().copied().unwrap_or(0.0);
    let span = (longest - usual).max(CLEAR_PAUSE.ln());
    members
        .windows(2)
        .zip(logs)
        .map(|(w, log)| match log {
            Some(l) => ((l - usual) / span).max(0.0),
            None if w[0].captured.is_some() => 1.0,
            None => 0.0,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::clip::Embedding;
    use crate::series::tree::test_support::{shot_at, with_look};

    /// (milliseconds, scene, bits); scene 0 is not analyzed.
    fn cut(shots: &[(i64, u64, u32)]) -> Option<usize> {
        let members: Vec<SeriesInput> = shots
            .iter()
            .enumerate()
            .map(|(i, &(ms, scene, bits))| {
                let p = shot_at(i as i64, ms);
                if scene == 0 {
                    p.input
                } else {
                    with_look(p, scene, bits).input
                }
            })
            .collect();
        smart_cut(&members)
    }

    #[test]
    fn cuts_where_the_content_changes_in_a_steady_burst() {
        let mut shots = [(0, 0, 0); 9];
        for (i, s) in shots.iter_mut().enumerate() {
            *s = (i as i64 * 100, if i < 3 { 1 } else { 2 }, (i % 3) as u32);
        }
        assert_eq!(cut(&shots), Some(3));
    }

    #[test]
    fn cuts_at_the_pause_when_everything_looks_the_same() {
        let shots: Vec<_> = (0..10)
            .map(|i| (i * 100 + if i >= 7 { 5_000 } else { 0 }, 1, (i % 2) as u32))
            .collect();
        assert_eq!(cut(&shots), Some(7));
    }

    #[test]
    fn a_change_of_content_beats_a_longer_pause_elsewhere() {
        let shots: Vec<_> = (0..12)
            .map(|i| {
                let scene = if i < 5 { 1 } else { 2 };
                (
                    i * 200 + if i >= 9 { 1_000 } else { 0 },
                    scene,
                    (i % 3) as u32,
                )
            })
            .collect();
        assert_eq!(cut(&shots), Some(5));
    }

    #[test]
    fn falls_back_to_the_longest_pause_then_the_middle() {
        // Not analyzed: 2 s, 3 s, 2 s, 40 s, 2 s.
        let times = [0, 2, 5, 7, 47, 49];
        let shots: Vec<_> = times.iter().map(|s| (s * 1_000, 0, 0)).collect();
        assert_eq!(cut(&shots), Some(4));
        let even: Vec<_> = (0..8).map(|i| (i * 1_000, 0, 0)).collect();
        assert_eq!(cut(&even), Some(4));
        let same: Vec<_> = (0..6).map(|i| (i * 1_000, 1, 0)).collect();
        assert_eq!(cut(&same), Some(3));
    }

    #[test]
    fn two_photos_have_one_cut_and_fewer_none() {
        assert_eq!(cut(&[(0, 1, 0), (100, 1, 0)]), Some(1));
        assert_eq!(cut(&[(0, 1, 0)]), None);
        assert_eq!(cut(&[]), None);
    }

    #[test]
    fn embeddings_find_what_hashes_miss() {
        let (a, b) = (
            Embedding::new(&[1.0, 0.0]).unwrap(),
            Embedding::new(&[0.8, 0.6]).unwrap(),
        );
        let members: Vec<SeriesInput> = (0..6)
            .map(|i| {
                let mut p = with_look(shot_at(i, i * 100), 1, 0).input;
                p.embedding = Some(if i < 2 { &a } else { &b });
                p
            })
            .collect();
        assert_eq!(smart_cut(&members), Some(2));
    }

    #[test]
    fn undated_photos_part_from_the_dated_ones() {
        let mut members: Vec<SeriesInput> = (0..5).map(|i| shot_at(i, i * 100).input).collect();
        members[3].captured = None;
        members[4].captured = None;
        assert_eq!(smart_cut(&members), Some(3));
    }

    #[test]
    fn a_very_long_series_is_searched_in_bounded_time() {
        let photos: Vec<_> = (0..20_000)
            .map(|i| {
                let scene = if i < 12_345 { 1 } else { 2 };
                with_look(shot_at(i, i * 100), scene, (i % 4) as u32).input
            })
            .collect();
        let start = std::time::Instant::now();
        assert_eq!(smart_cut(&photos), Some(12_345));
        assert!(start.elapsed().as_secs_f32() < 2.0, "{:?}", start.elapsed());
    }
}
