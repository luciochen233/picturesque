//! How well neighbouring photos belong together, from the rhythm of the
//! shooting and what the photos show (`docs/features/series.rst`,
//! ADR-0023).
//!
//! Nothing here is a fixed pause: a pause counts as long or short against
//! the pauses around it, and a likeness against how alike the photos of the
//! same shoot are anyway.

use std::collections::HashMap;
use std::ops::Range;

use super::group::{GroupSettings, near};
use super::tree::SeriesFacts;
use crate::photo::PhotoId;

/// Gaps on each side of a pause that make up the local rhythm.
const RHYTHM_WINDOW: usize = 30;
/// Shortest gap in seconds; a burst's frames are not told apart below it.
const MIN_GAP: f32 = 0.05;
/// The same for cameras that store whole seconds, where a gap of 0 is
/// really anything under a second.
const MIN_GAP_WHOLE_SECONDS: f32 = 0.3;
/// Short and long pauses less than this many times apart are one rhythm.
const ONE_RHYTHM: f32 = 4.0;
/// Limits of the pause (seconds) that separates short from long.
const MIN_SCALE: f32 = 0.5;
const MAX_SCALE: f32 = 30.0;

/// Photos this far apart are compared to learn how alike the photos of a
/// shoot are in general.
const BASELINE_OFFSETS: [usize; 4] = [8, 13, 21, 34];
/// Photos on each side of a pause that make up that baseline.
const BASELINE_WINDOW: usize = 40;
/// Fewest comparisons worth a baseline.
const BASELINE_MIN: usize = 10;
/// The baseline without enough photos.
const DEFAULT_BASELINE: f32 = 0.75;

// The score, as log-odds: 0 is as likely together as apart.
const BIAS: f32 = 0.2;
const PAUSE: f32 = -1.5;
const LOOK_AND_HASH: (f32, f32) = (2.2, 2.0);
const LOOK_ONLY: f32 = 3.4;
const HASH_ONLY: f32 = 3.6;
/// Stands in for the content of photos not analyzed yet: what two shots of
/// one series usually add.
const NOT_ANALYZED: f32 = 1.2;
/// A pause of unknown length counts as a clearly long one.
const UNKNOWN_PAUSE: f32 = 1.0;

/// What a pause and a likeness are measured against at one place.
#[derive(Debug, Clone, Copy, PartialEq)]
struct Local {
    /// The pause (seconds) between short and long ones here.
    scale: f32,
    /// How alike (cosine) photos of the shoot are here in general.
    baseline: f32,
    min_gap: f32,
}

const UNKNOWN_LOCAL: Local = Local {
    scale: 5.0,
    baseline: DEFAULT_BASELINE,
    min_gap: MIN_GAP,
};

/// Every dated photo in capture order, with how well each belongs to the
/// one before it. Corrections play no part, so they never change how other
/// photos are judged.
#[derive(Debug)]
pub(super) struct Timeline<'a, 'b> {
    shots: Vec<&'b SeriesFacts<'a>>,
    position: HashMap<PhotoId, usize>,
    /// Per photo but the last: the pause after it.
    local: Vec<Local>,
    links: Vec<Option<f32>>,
    limits: GroupSettings,
}

impl<'a, 'b> Timeline<'a, 'b> {
    pub fn new(photos: &'b [SeriesFacts<'a>], limits: GroupSettings) -> Self {
        let mut shots: Vec<&SeriesFacts> = photos
            .iter()
            .filter(|p| p.input.captured.is_some())
            .collect();
        shots.sort_by_key(|p| p.input.order());
        let position = shots
            .iter()
            .enumerate()
            .map(|(i, p)| (p.input.id, i))
            .collect();
        let mut local = vec![UNKNOWN_LOCAL; shots.len().saturating_sub(1)];
        for session in sessions(&shots, limits) {
            measure(
                &shots[session.clone()],
                &mut local[session.start..session.end - 1],
            );
        }
        let links = (0..local.len())
            .map(|k| link(&shots, k, local[k], limits))
            .collect();
        Self {
            shots,
            position,
            local,
            links,
            limits,
        }
    }

    pub fn shots(&self) -> &[&'b SeriesFacts<'a>] {
        &self.shots
    }

    /// Log-odds that shot `i` (from 1) belongs with the one before it;
    /// `None` across a boundary nothing else can bridge (a pause beyond the
    /// longest, a jump in place).
    pub fn link_before(&self, i: usize) -> Option<f32> {
        self.links[i - 1]
    }

    /// How likely `members` (in capture order) belong together, 0–1: midway
    /// between the weakest and the average link of consecutive photos.
    /// `None` for fewer than two photos.
    pub fn likeliness(&self, members: &[&SeriesFacts<'_>]) -> Option<f32> {
        let at = |i: usize| self.position.get(&members[i].input.id).copied();
        let links = (1..members.len()).map(|i| {
            let score = match (at(i - 1), at(i)) {
                (Some(a), Some(b)) if a + 1 == b => self.links[a],
                (_, b) => {
                    let local = b
                        .and_then(|b| self.local.get(b.checked_sub(1)?))
                        .copied()
                        .unwrap_or(UNKNOWN_LOCAL);
                    link(members, i - 1, local, self.limits)
                }
            };
            score.map_or(0.0, probability)
        });
        let (mut lowest, mut sum, mut count) = (1.0f32, 0.0f32, 0u32);
        for p in links {
            lowest = lowest.min(p);
            sum += p;
            count += 1;
        }
        (count > 0).then(|| 0.5 * lowest + 0.5 * sum / count as f32)
    }
}

fn probability(log_odds: f32) -> f32 {
    1.0 / (1.0 + (-log_odds).exp())
}

/// Runs of shots without a boundary that nothing can bridge.
fn sessions(shots: &[&SeriesFacts<'_>], limits: GroupSettings) -> Vec<Range<usize>> {
    let mut out = Vec::new();
    let mut start = 0;
    for i in 1..=shots.len() {
        if i == shots.len() || !near(shots[i - 1], shots[i], limits) {
            out.push(start..i);
            start = i;
        }
    }
    out
}

/// Seconds between two photos; infinite when a capture time is missing.
pub(super) fn pause(a: &SeriesFacts<'_>, b: &SeriesFacts<'_>) -> f32 {
    match (a.input.captured, b.input.captured) {
        (Some(a), Some(b)) => (b - a).num_milliseconds() as f32 / 1000.0,
        _ => f32::INFINITY,
    }
}

/// The rhythm and the general likeness around every pause of one session.
fn measure(shots: &[&SeriesFacts<'_>], local: &mut [Local]) {
    use chrono::Timelike;
    let whole_seconds = shots
        .iter()
        .all(|p| p.input.captured.is_none_or(|t| t.nanosecond() == 0));
    let min_gap = if whole_seconds {
        MIN_GAP_WHOLE_SECONDS
    } else {
        MIN_GAP
    };
    let gaps: Vec<f32> = shots
        .windows(2)
        .map(|w| pause(w[0], w[1]).max(min_gap).ln())
        .collect();
    let likeness: Vec<Vec<Option<f32>>> = BASELINE_OFFSETS
        .iter()
        .map(|offset| {
            shots
                .iter()
                .zip(shots.iter().skip(*offset))
                .map(|(a, b)| Some(a.input.embedding?.similarity(b.input.embedding?)))
                .collect()
        })
        .collect();
    let mut scratch = Vec::new();
    for (k, l) in local.iter_mut().enumerate() {
        scratch.clear();
        scratch
            .extend(&gaps[k.saturating_sub(RHYTHM_WINDOW)..gaps.len().min(k + RHYTHM_WINDOW + 1)]);
        let scale = pause_scale(&mut scratch);
        scratch.clear();
        for (offset, values) in BASELINE_OFFSETS.iter().zip(&likeness) {
            let end = (k + BASELINE_WINDOW + 1)
                .saturating_sub(*offset)
                .min(values.len());
            let start = k.saturating_sub(BASELINE_WINDOW).min(end);
            scratch.extend(values[start..end].iter().flatten());
        }
        *l = Local {
            scale,
            baseline: baseline(&mut scratch),
            min_gap,
        };
    }
}

/// The pause between the short and the long ones among `gaps` (natural
/// logarithms): the middle of the two groups that differ most (Otsu's
/// method). When all are of one kind, a pause must clearly exceed them.
fn pause_scale(gaps: &mut [f32]) -> f32 {
    gaps.sort_by(f32::total_cmp);
    let total: f32 = gaps.iter().sum();
    let mean = total / gaps.len().max(1) as f32;
    let mut best = (0.0f32, mean, mean);
    let mut below = 0.0;
    for k in 1..gaps.len() {
        below += gaps[k - 1];
        let (n, m) = (k as f32, (gaps.len() - k) as f32);
        let (low, high) = (below / n, (total - below) / m);
        let between = n * m * (high - low).powi(2);
        if between > best.0 {
            best = (between, low, high);
        }
    }
    let (_, low, high) = best;
    let middle = if high - low < ONE_RHYTHM.ln() {
        mean + ONE_RHYTHM.ln() / 2.0
    } else {
        (low + high) / 2.0
    };
    middle.exp().clamp(MIN_SCALE, MAX_SCALE)
}

fn baseline(values: &mut [f32]) -> f32 {
    if values.len() < BASELINE_MIN {
        return DEFAULT_BASELINE;
    }
    let middle = values.len() / 2;
    let (_, median, _) = values.select_nth_unstable_by(middle, f32::total_cmp);
    median.clamp(0.6, 0.95)
}

/// Log-odds that `shots[k + 1]` belongs with `shots[k]`. Besides those two,
/// the two photos before and the one after count when no longer pause
/// separates them, so one odd frame does not break a series.
fn link(shots: &[&SeriesFacts<'_>], k: usize, local: Local, limits: GroupSettings) -> Option<f32> {
    if !near(shots[k], shots[k + 1], limits) {
        return None;
    }
    let gap = pause(shots[k], shots[k + 1]);
    let mut first = k;
    while first > 0 && k - first < 2 && pause(shots[first - 1], shots[first]) <= gap {
        first -= 1;
    }
    let mut last = k + 1;
    if last + 1 < shots.len() && pause(shots[last], shots[last + 1]) <= gap {
        last += 1;
    }
    let (mut look, mut bits): (Option<f32>, Option<u32>) = (None, None);
    for a in &shots[first..=k] {
        for b in &shots[k + 1..=last] {
            if let (Some(x), Some(y)) = (a.input.embedding, b.input.embedding) {
                look = Some(look.map_or(x.similarity(y), |l| l.max(x.similarity(y))));
            }
            if let (Some(x), Some(y)) = (a.input.signature, b.input.signature) {
                bits = Some(bits.map_or(x.distance(&y), |d| d.min(x.distance(&y))));
            }
        }
    }
    let look = look.map(|c| ((c - local.baseline) / (1.0 - local.baseline)).clamp(-1.5, 1.0));
    let hash = bits.map(|d| (1.0 - d as f32 / 24.0).max(-0.33));
    let content = match (look, hash) {
        (Some(l), Some(h)) => LOOK_AND_HASH.0 * l + LOOK_AND_HASH.1 * h,
        (Some(l), None) => LOOK_ONLY * l,
        (None, Some(h)) => HASH_ONLY * h,
        (None, None) => NOT_ANALYZED,
    };
    let relative = if gap.is_finite() {
        (gap.max(local.min_gap) / local.scale).ln()
    } else {
        UNKNOWN_PAUSE
    };
    Some(BIAS + PAUSE * relative + content)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::clip::Embedding;
    use crate::series::tree::test_support::{shot_at, with_look};

    fn scale(gaps: &[f32]) -> f32 {
        pause_scale(&mut gaps.iter().map(|g| g.ln()).collect::<Vec<_>>())
    }

    #[test]
    fn the_scale_lies_between_the_two_rhythms() {
        // Bursts at 10 frames a second, 10 s apart.
        let s = scale(&[0.1, 0.1, 0.1, 10.0, 0.1, 0.1, 10.0, 0.1]);
        assert!((s - 1.0).abs() < 0.05, "{s}");
        // Single shots every 5 s: a pause must clearly exceed that.
        let s = scale(&[5.0, 4.0, 6.0, 5.0]);
        assert!((9.0..11.0).contains(&s), "{s}");
        // Never below half a second nor above half a minute.
        assert_eq!(scale(&[0.05, 0.05, 0.05]), 0.5);
        assert_eq!(scale(&[300.0, 280.0]), 30.0);
        // One pause alone is its own rhythm.
        assert!((scale(&[4.0]) - 8.0).abs() < 0.01);
    }

    #[test]
    fn a_pause_is_long_or_short_against_the_pauses_around_it() {
        // The same 3 s: a break between bursts, or part of slow shooting.
        let bursts: Vec<_> = (0..20)
            .map(|i| shot_at(i, (i / 5) * 3_000 + (i % 5) * 100))
            .collect();
        let slow: Vec<_> = (0..20).map(|i| shot_at(i, i * 3_000)).collect();
        let limits = GroupSettings::default();
        let bursts = Timeline::new(&bursts, limits);
        let slow = Timeline::new(&slow, limits);
        assert!(bursts.link_before(5).unwrap() < 0.0);
        assert!(bursts.link_before(4).unwrap() > 0.0);
        assert!(slow.link_before(5).unwrap() > 0.0);
    }

    #[test]
    fn a_likeness_counts_against_the_shoots_own_baseline() {
        // Everything in this shoot is alike (one field, one light); only
        // photo 20 on shows something else, at the same pace.
        let alike = |angle: f32| Embedding::new(&[angle.cos(), angle.sin()]).unwrap();
        let looks: Vec<Embedding> = (0..40)
            .map(|i| alike(if i < 20 { 0.0 } else { 0.35 } + i as f32 * 0.004))
            .collect();
        let photos: Vec<_> = looks
            .iter()
            .enumerate()
            .map(|(i, e)| {
                let mut p = shot_at(i as i64, i as i64 * 1_000);
                p.input.embedding = Some(e);
                p
            })
            .collect();
        let timeline = Timeline::new(&photos, GroupSettings::default());
        let change = timeline.link_before(20).unwrap();
        for i in (1..40).filter(|i| *i != 20) {
            assert!(timeline.link_before(i).unwrap() > change + 1.0, "{i}");
        }
        // An absolute limit would call the two scenes the same (0.94).
        assert!(looks[19].similarity(&looks[20]) > 0.93);
    }

    #[test]
    fn whole_second_times_are_not_taken_for_perfect_bursts() {
        // Three frames a second, stored as 0, 0, 0, 1, 1, 1, ...
        let photos: Vec<_> = (0..30)
            .map(|i| with_look(shot_at(i, i / 3 * 1_000), 1, (i % 3) as u32))
            .collect();
        let timeline = Timeline::new(&photos, GroupSettings::default());
        assert!((1..30).all(|i| timeline.link_before(i).unwrap() > 0.0));
    }

    #[test]
    fn one_odd_frame_does_not_weaken_the_next_link() {
        let photos = [
            with_look(shot_at(1, 0), 1, 0),
            with_look(shot_at(2, 500), 1, 1),
            with_look(shot_at(3, 1_000), 9, 0),
            with_look(shot_at(4, 1_500), 1, 2),
        ];
        let timeline = Timeline::new(&photos, GroupSettings::default());
        assert!((1..4).all(|i| timeline.link_before(i).unwrap() > 0.0));
    }

    #[test]
    fn likeliness_is_led_by_the_weakest_link() {
        let photos: Vec<_> = (0..12)
            .map(|i| with_look(shot_at(i, i * 100 + if i > 5 { 60_000 } else { 0 }), 1, 0))
            .collect();
        let timeline = Timeline::new(&photos, GroupSettings::default());
        let all: Vec<_> = photos.iter().collect();
        let burst = timeline.likeliness(&all[..6]).unwrap();
        let both = timeline.likeliness(&all).unwrap();
        assert!(burst > 0.95, "{burst}");
        assert!(both < burst - 0.3, "{both}");
        // Skipping photos judges the pairs that are left.
        let skipping = timeline
            .likeliness(&[&photos[0], &photos[2], &photos[4]])
            .unwrap();
        assert!((0.9..=1.0).contains(&skipping), "{skipping}");
        assert_eq!(timeline.likeliness(&all[..1]), None);
    }

    #[test]
    fn undated_photos_can_be_judged_by_content() {
        let mut undated = with_look(shot_at(3, 0), 1, 1);
        undated.input.captured = None;
        let mut other = undated;
        other.input.id = PhotoId(4);
        other = with_look(other, 5, 0);
        let photos = [
            with_look(shot_at(1, 0), 1, 0),
            with_look(shot_at(2, 100), 1, 0),
            undated,
            other,
        ];
        let timeline = Timeline::new(&photos, GroupSettings::default());
        assert_eq!(timeline.shots().len(), 2);
        let alike = timeline
            .likeliness(&[&photos[0], &photos[1], &photos[2]])
            .unwrap();
        let unlike = timeline
            .likeliness(&[&photos[0], &photos[1], &photos[3]])
            .unwrap();
        assert!(alike > 0.7 && unlike < 0.6, "{alike} {unlike}");
    }
}
