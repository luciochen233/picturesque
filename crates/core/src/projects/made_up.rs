//! Made-up libraries for the tests.

use chrono::{Duration, FixedOffset, NaiveDate, NaiveDateTime};

use super::{ProjectPhoto, suggest_projects};
use crate::metadata::{CaptureTime, GeoPoint};
use crate::photo::PhotoId;

/// Kilometres north of the photographer's home, near San José.
pub(super) fn north(km: f64) -> Option<GeoPoint> {
    GeoPoint::new(37.33 + km / 111.2, -121.89)
}

pub(super) const HOME: f64 = 0.0;
/// Hours east of UTC at home.
const HERE: i32 = -8;

/// `day` days after 1 March 2026, at `hour` o'clock (24 and more: the next
/// day).
pub(super) fn at(day: i64, hour: f64) -> NaiveDateTime {
    let start = NaiveDate::from_ymd_opt(2026, 3, 1)
        .unwrap()
        .and_hms_opt(0, 0, 0)
        .unwrap();
    start + Duration::days(day) + Duration::milliseconds((hour * 3_600_000.0) as i64)
}

/// A library under construction. Photo ids count up from 1.
#[derive(Default)]
pub(super) struct Library {
    pub photos: Vec<ProjectPhoto>,
}

impl Library {
    /// Adds `count` photos spread evenly over `minutes`, and returns their
    /// ids.
    pub fn shoot(
        &mut self,
        count: usize,
        start: NaiveDateTime,
        minutes: f64,
        location: Option<GeoPoint>,
    ) -> Vec<i64> {
        self.shoot_in(count, start, minutes, location, Some(HERE))
    }

    /// `shoot`, with the clock at `offset` hours east of UTC.
    pub fn shoot_in(
        &mut self,
        count: usize,
        start: NaiveDateTime,
        minutes: f64,
        location: Option<GeoPoint>,
        offset: Option<i32>,
    ) -> Vec<i64> {
        let step = minutes * 60_000.0 / (count.max(2) - 1) as f64;
        (0..count)
            .map(|i| {
                let id = self.photos.len() as i64 + 1;
                let local = start + Duration::milliseconds((step * i as f64) as i64);
                let offset = offset.and_then(|h| FixedOffset::east_opt(h * 3600));
                self.photos.push(ProjectPhoto {
                    id: PhotoId(id),
                    taken: Some(CaptureTime::new(local, offset)),
                    location,
                    series: None,
                    day: None,
                    imported: 0,
                });
                id
            })
            .collect()
    }

    /// 1 to 5 snapshots near home on each of `days`.
    pub fn snapshots(&mut self, days: impl Iterator<Item = i64>) {
        for day in days {
            let count = 1 + (day * 7 % 5) as usize;
            let around = north(HOME + (day % 3) as f64);
            self.shoot(count, at(day, 12.0 + (day % 4) as f64), 200.0, around);
        }
    }

    pub fn series(&mut self, ids: &[i64]) {
        for id in ids {
            self.photos[*id as usize - 1].series = Some(PhotoId(ids[0]));
        }
    }

    pub fn suggested(&self) -> Vec<Vec<i64>> {
        suggest_projects(&self.photos)
            .iter()
            .map(|s| s.photos.iter().map(|id| id.0).collect())
            .collect()
    }
}
