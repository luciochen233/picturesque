//! The day each photo belongs to.
//!
//! A day follows the shoot, not midnight: photos taken after midnight stay
//! with the evening before as long as the shooting goes on
//! (`docs/architecture/decisions/0024-days.rst`). Times are the pictures'
//! own local times; the computer's time zone plays no part.

use chrono::{NaiveDate, NaiveDateTime, NaiveTime, TimeDelta};

use crate::metadata::CaptureTime;

/// From this time on, a photo is on its own date however little time passed
/// since the one before it.
const MORNING: NaiveTime = NaiveTime::from_hms_opt(6, 0, 0).expect("a valid time");

/// The longest pause within one night.
const LONGEST_PAUSE: TimeDelta = TimeDelta::hours(3);

/// The day of every unit: a series, or a photo in none, given by the capture
/// times of its dated photos. A unit is never divided, and one without a
/// dated photo has no day.
///
/// Units are walked in the order of their first photos (equal ones as
/// given). A unit is on the local date of its first photo. When that is
/// before 06:00, it stays with the day before if the photo taken right
/// before it belongs to that day, at most 3 hours earlier. Days never go
/// backwards along the walk.
pub fn unit_days<U: AsRef<[CaptureTime]>>(units: &[U]) -> Vec<Option<NaiveDate>> {
    let first = |unit: &U| {
        let times = unit.as_ref().iter();
        times.min_by_key(|t| t.local).copied()
    };
    let mut walk: Vec<(CaptureTime, usize)> = units
        .iter()
        .enumerate()
        .filter_map(|(unit, u)| Some((first(u)?, unit)))
        .collect();
    walk.sort_by_key(|(start, unit)| (start.local, *unit));

    // Every photo with the step of the walk that brings it.
    let mut photos: Vec<(NaiveDateTime, usize, CaptureTime)> = walk
        .iter()
        .enumerate()
        .flat_map(|(step, (_, unit))| {
            let times = units[*unit].as_ref().iter();
            times.map(move |t| (t.local, step, *t))
        })
        .collect();
    photos.sort_by_key(|(local, step, _)| (*local, *step));

    let mut days = vec![None; units.len()];
    let mut assigned: Vec<NaiveDate> = Vec::with_capacity(walk.len());
    let mut taken = photos.iter().peekable();
    // The latest photo at or before the start of the unit, of those walked:
    // a series walked earlier can reach far beyond it.
    let mut before: Option<(usize, CaptureTime)> = None;
    for (step, (start, unit)) in walk.iter().enumerate() {
        while let Some((_, of, time)) =
            taken.next_if(|(local, of, _)| (*local, *of) < (start.local, step))
        {
            before = Some((*of, *time));
        }
        let date = start.local.date();
        let day = before
            .filter(|_| start.local.time() < MORNING)
            .filter(|(of, time)| date.pred_opt() == Some(assigned[*of]) && one_night(time, start))
            .map_or(date, |(of, _)| assigned[of]);
        // Next to series that overlap in time, the photo right before can
        // be of an earlier day than the unit before.
        let day = assigned.last().map_or(day, |last| day.max(*last));
        assigned.push(day);
        days[*unit] = Some(day);
    }
    days
}

/// Whether the shooting went on from one photo to the next: in real time
/// when both know their UTC offset, else by their clocks.
fn one_night(before: &CaptureTime, after: &CaptureTime) -> bool {
    let pause = match (before.utc(), after.utc()) {
        (Some(a), Some(b)) => b - a,
        _ => after.local - before.local,
    };
    pause.abs() <= LONGEST_PAUSE
}

#[cfg(test)]
mod tests {
    use chrono::FixedOffset;

    use super::*;

    /// `"12 23:10"` is 23:10 on 12 October 2026; `"2026-12-31 23:10"` works
    /// too, and `+2` or `-6` at the end is the UTC offset in hours.
    fn at(text: &str) -> CaptureTime {
        let mut parts = text.split(' ');
        let (date, time) = (parts.next().unwrap(), parts.next().unwrap());
        let date = if date.len() > 2 {
            date.parse().unwrap()
        } else {
            NaiveDate::from_ymd_opt(2026, 10, date.parse().unwrap()).unwrap()
        };
        let time = NaiveTime::parse_from_str(time, "%H:%M").unwrap();
        let offset = parts
            .next()
            .map(|o| FixedOffset::east_opt(o.parse::<i32>().unwrap() * 3600).unwrap());
        CaptureTime::new(date.and_time(time), offset)
    }

    /// The day of the month of each unit; a unit is its photos' times
    /// separated by commas, empty for an undated one.
    fn days(units: &[&str]) -> Vec<Option<u32>> {
        dates(units)
            .into_iter()
            .map(|d| d.map(|d| chrono::Datelike::day(&d)))
            .collect()
    }

    fn dates(units: &[&str]) -> Vec<Option<NaiveDate>> {
        let units: Vec<Vec<CaptureTime>> = units
            .iter()
            .map(|u| u.split(',').filter(|t| !t.is_empty()).map(at).collect())
            .collect();
        unit_days(&units)
    }

    #[test]
    fn units_follow_the_shoot() {
        let cases: &[(&str, &[&str], &[u32])] = &[
            (
                "an evening of short series stays on its day",
                &[
                    "12 23:00,12 23:05",
                    "12 23:40,12 23:41",
                    "13 00:10,13 00:12",
                    "13 01:30",
                    "13 02:20,13 02:21",
                    "13 03:00",
                ],
                &[12, 12, 12, 12, 12, 12],
            ),
            (
                "it ends at the first pause over 3 hours",
                &["12 23:00", "13 02:00", "13 05:01", "13 05:30"],
                &[12, 12, 13, 13],
            ),
            (
                "a pause of exactly 3 hours goes on",
                &["12 23:00", "13 02:00", "13 05:00"],
                &[12, 12, 12],
            ),
            (
                "06:00 is the next day even without a pause",
                &["12 23:50", "13 02:30", "13 05:20", "13 05:59", "13 06:00"],
                &[12, 12, 12, 12, 13],
            ),
            (
                "a series over midnight is whole",
                &["12 23:58,13 00:03,13 04:00", "13 04:30"],
                &[12, 12],
            ),
            (
                "a series over 06:00 stays with the day it is in",
                &["12 23:30", "13 01:30,13 04:00,13 07:00", "13 07:10"],
                &[12, 12, 13],
            ),
            (
                "after a quiet day, photos after midnight are on their date",
                &["11 23:30", "13 00:30", "13 00:40,13 03:00"],
                &[11, 13, 13],
            ),
            (
                "an afternoon does not reach into the night",
                &["12 18:00", "13 00:30"],
                &[12, 13],
            ),
            (
                "two nights in a row",
                &[
                    "12 22:00", "12 23:59", "13 01:00", "13 20:00", "13 23:00", "14 00:30",
                    "14 02:00", "14 12:00",
                ],
                &[12, 12, 12, 13, 13, 13, 13, 14],
            ),
            (
                "one night never goes on into the one after",
                &["12 23:30", "13 01:00", "14 00:10"],
                &[12, 12, 14],
            ),
        ];
        for (name, units, expected) in cases {
            let expected: Vec<_> = expected.iter().copied().map(Some).collect();
            assert_eq!(days(units), expected, "{name}");
        }
    }

    #[test]
    fn new_years_eve_stays_in_the_old_year() {
        let eve = NaiveDate::from_ymd_opt(2026, 12, 31);
        assert_eq!(
            dates(&["2026-12-31 23:55,2027-01-01 00:01", "2027-01-01 01:20"]),
            [eve, eve]
        );
    }

    #[test]
    fn the_pause_is_real_time_when_both_offsets_are_known() {
        let cases: &[(&str, [&str; 2], u32)] = &[
            (
                "40 minutes on the clocks, 8 hours apart",
                ["12 23:50 +2", "13 00:30 -6"],
                13,
            ),
            ("the other way round", ["12 23:50 -6", "13 00:30 +2"], 13),
            (
                "4 hours on the clocks, 2 apart",
                ["12 21:00 +1", "13 01:00 +3"],
                12,
            ),
            ("the same offset", ["12 23:50 +2", "13 00:30 +2"], 12),
            ("only the first is known", ["12 23:50 +2", "13 00:30"], 12),
            ("only the second is known", ["12 23:50", "13 00:30 -6"], 12),
            (
                "one unknown, too long on the clocks",
                ["12 21:00", "13 01:00 +3"],
                13,
            ),
        ];
        for (name, units, expected) in cases {
            assert_eq!(days(units), [Some(12), Some(*expected)], "{name}");
        }
    }

    #[test]
    fn the_photo_right_before_can_be_of_any_unit_walked() {
        // A series merged by hand reaches days ahead: at 00:30 its last
        // photo is still to come, the evening's own photos count.
        assert_eq!(
            days(&["10 12:00,14 09:00", "12 23:40", "13 00:30", "13 02:00"]),
            [10, 12, 12, 12].map(Some)
        );
        // Its photo of the evening belongs to the day it began, so what
        // follows it after midnight starts a day.
        assert_eq!(days(&["10 12:00,12 23:50", "13 00:30"]), [10, 13].map(Some));
        // The last photo of a long series counts, not its first.
        assert_eq!(days(&["12 20:00,13 01:00", "13 03:30"]), [12, 12].map(Some));
    }

    #[test]
    fn days_do_not_go_back_next_to_overlapping_series() {
        // 01:00 is 4 hours after the photo before it, so it starts the day;
        // the series around it goes on at 01:30.
        assert_eq!(
            days(&["12 21:00,13 01:30", "13 01:00", "13 02:00"]),
            [12, 13, 13].map(Some)
        );
    }

    #[test]
    fn undated_units_have_no_day_and_the_order_does_not_matter() {
        assert_eq!(days(&[]), []);
        assert_eq!(
            days(&["", "13 01:00", "", "12 23:30"]),
            [None, Some(12), None, Some(12)]
        );
    }

    /// Repeatable pseudo-random numbers below `n`.
    fn random(state: &mut u64, n: u64) -> u64 {
        *state = state
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        (*state >> 33) % n
    }

    #[test]
    fn days_never_decrease_along_the_walk() {
        let mut state = 7;
        let origin = at("01 00:00").local;
        for round in 0..400 {
            // Some libraries with photos every few minutes, some sparse,
            // with and without offsets, some with series reaching far.
            let spread = [3 * 1440, 10 * 1440, 40 * 1440][round % 3];
            let reach = [30, 600, 5000][round / 3 % 3];
            let units: Vec<Vec<CaptureTime>> = (0..60)
                .map(|_| {
                    let start = random(&mut state, spread);
                    (0..random(&mut state, 5))
                        .map(|_| {
                            let minute = start + random(&mut state, reach);
                            let offset = match random(&mut state, 4) {
                                0 => None,
                                n => FixedOffset::east_opt((n as i32 - 2) * 5 * 3600),
                            };
                            CaptureTime::new(origin + TimeDelta::minutes(minute as i64), offset)
                        })
                        .collect()
                })
                .collect();
            let days = unit_days(&units);
            let mut walk: Vec<(NaiveDateTime, usize)> = units
                .iter()
                .enumerate()
                .filter_map(|(i, u)| Some((u.iter().map(|t| t.local).min()?, i)))
                .collect();
            walk.sort_unstable();
            assert_eq!(walk.len(), days.iter().flatten().count());
            let mut last = NaiveDate::MIN;
            for (start, i) in walk {
                let day = days[i].unwrap();
                assert!(day >= last, "round {round}: {day} after {last}");
                let date = start.date();
                assert!(
                    day == date || day.succ_opt() == Some(date),
                    "{day}: {start}"
                );
                assert!(day == date || start.time() < MORNING, "{day}: {start}");
                last = day;
            }
        }
    }
}
