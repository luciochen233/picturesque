//! The days photos belong to (`photo_day`) and the calendar.

use std::collections::{BTreeMap, HashMap, HashSet};

use chrono::NaiveDate;
use picturesque_app::library::{CalendarDay, Counted, PhotoQuery};
use picturesque_app::ports::catalog::CatalogError;
use picturesque_core::photo::PhotoId;
use rusqlite::types::Value;
use rusqlite::{Connection, Row, params, params_from_iter};

use super::filters::filters;
use super::query::{DAY_SQL, PAGE_FROM, QUALITY_SQL, where_sql};
use super::{SqliteCatalog, storage};

/// SQL that keeps the photos `p` of the days from `from` to `to` (both
/// included), with its parameters; `None` without either. It follows
/// `DAY_SQL` without needing the joins of `PAGE_FROM`, and finds a few days
/// in a large library through the index on the day.
pub(super) fn day_filter(from: Option<&str>, to: Option<&str>) -> Option<(String, Vec<Value>)> {
    let bound = |day: &str| Value::Text(day.to_owned());
    let (within, bounds) = match (from, to) {
        (None, None) => return None,
        (Some(from), None) => (">= ?", vec![bound(from)]),
        (None, Some(to)) => ("<= ?", vec![bound(to)]),
        (Some(from), Some(to)) => ("BETWEEN ? AND ?", vec![bound(from), bound(to)]),
    };
    let clause = format!(
        "p.id IN (SELECT dy.photo_id FROM photo_day dy WHERE dy.day {within}
           UNION ALL
           SELECT dq.id FROM photo dq
             LEFT JOIN photo_day dy ON dy.photo_id = dq.id
             LEFT JOIN series_member dm ON dm.photo_id = dq.id
           WHERE dy.photo_id IS NULL
             AND substr(coalesce(dm.group_start, dq.captured_local), 1, 10) {within})"
    );
    // Once for the photos with a row, once for those without.
    let values = [bounds.clone(), bounds].concat();
    Some((clause, values))
}

/// How many of the photos matching `clauses` each day has, newest first, and
/// how many have no day.
pub(super) fn day_counts(
    conn: &Connection,
    clauses: &[String],
    values: &[Value],
) -> Result<(Vec<Counted<String>>, usize), CatalogError> {
    let mut stmt = conn
        .prepare(&format!(
            "SELECT {DAY_SQL}, count(*) {PAGE_FROM} {} GROUP BY 1 ORDER BY 1 DESC",
            where_sql(clauses)
        ))
        .map_err(storage)?;
    let rows = stmt
        .query_map(params_from_iter(values.iter()), |r| {
            Ok((r.get::<_, Option<String>>(0)?, r.get::<_, i64>(1)?))
        })
        .map_err(storage)?;
    let mut days = Vec::new();
    let mut undated = 0;
    for row in rows {
        match row.map_err(storage)? {
            (Some(value), n) => days.push(Counted {
                value,
                count: n as usize,
            }),
            (None, n) => undated = n as usize,
        }
    }
    Ok((days, undated))
}

/// How good a photo is as the picture of its day: any photo before a
/// rejected one, then by score (photos without one last), then the first.
#[derive(Debug, Clone, Copy)]
struct Cover {
    id: i64,
    rejected: bool,
    score: Option<f64>,
}

impl Cover {
    /// From the columns 2 to 4 of `load_calendar_days`.
    fn read(row: &Row<'_>) -> rusqlite::Result<Self> {
        Ok(Self {
            id: row.get(2)?,
            rejected: row.get(3)?,
            score: row.get(4)?,
        })
    }

    fn better_than(&self, other: &Self) -> bool {
        let score = |c: &Self| c.score.unwrap_or(f64::NEG_INFINITY);
        other
            .rejected
            .cmp(&self.rejected)
            .then(score(self).total_cmp(&score(other)))
            .then(other.id.cmp(&self.id))
            .is_gt()
    }
}

impl SqliteCatalog {
    pub(super) fn save_days(&self, days: &[(PhotoId, NaiveDate)]) -> Result<(), CatalogError> {
        let mut conn = self.conn();
        let tx = conn.transaction().map_err(storage)?;
        {
            let mut stmt = tx
                .prepare("SELECT photo_id, day FROM photo_day")
                .map_err(storage)?;
            let mut stored: HashMap<i64, String> = stmt
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
                .map_err(storage)?
                .collect::<Result<_, _>>()
                .map_err(storage)?;
            // Selected from `photo`: one deleted meanwhile is left out.
            let mut set = tx
                .prepare(
                    "INSERT INTO photo_day (photo_id, day) SELECT id, ?2 FROM photo WHERE id = ?1
                     ON CONFLICT (photo_id) DO UPDATE SET day = excluded.day",
                )
                .map_err(storage)?;
            for (id, day) in days {
                let day = day.format("%Y-%m-%d").to_string();
                if stored.remove(&id.0).as_ref() != Some(&day) {
                    set.execute(params![id.0, day]).map_err(storage)?;
                }
            }
            let mut clear = tx
                .prepare("DELETE FROM photo_day WHERE photo_id = ?1")
                .map_err(storage)?;
            for id in stored.keys() {
                clear.execute([id]).map_err(storage)?;
            }
        }
        tx.commit().map_err(storage)
    }

    pub(super) fn load_calendar_days(
        &self,
        query: &PhotoQuery,
    ) -> Result<Vec<CalendarDay>, CatalogError> {
        self.read(|conn| {
            let (mut clauses, values) = filters(conn, query)?;
            clauses.push(format!("{DAY_SQL} IS NOT NULL"));
            let mut stmt = conn
                .prepare(&format!(
                    "SELECT {DAY_SQL}, sm.series_id, p.id, coalesce(d.flag = 'reject', 0),
                            {QUALITY_SQL}
                     {PAGE_FROM} {}",
                    where_sql(&clauses)
                ))
                .map_err(storage)?;
            let mut rows = stmt
                .query(params_from_iter(values.iter()))
                .map_err(storage)?;
            let mut days: BTreeMap<String, (u32, HashSet<i64>, Cover)> = BTreeMap::new();
            while let Some(row) = rows.next().map_err(storage)? {
                let photo = Cover::read(row).map_err(storage)?;
                let series: Option<i64> = row.get(1).map_err(storage)?;
                let day = row.get_ref(0).map_err(storage)?.as_str().map_err(storage)?;
                if !days.contains_key(day) {
                    days.insert(day.to_owned(), (0, HashSet::new(), photo));
                }
                if let Some((photos, all_series, cover)) = days.get_mut(day) {
                    *photos += 1;
                    all_series.extend(series);
                    if photo.better_than(cover) {
                        *cover = photo;
                    }
                }
            }
            Ok(days
                .into_iter()
                .rev()
                .map(|(day, (photos, series, cover))| CalendarDay {
                    day,
                    photos,
                    series: series.len() as u32,
                    cover_id: cover.id,
                })
                .collect())
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::migrations::migrate;

    /// Opening a day reads its photos from the index; only the search for
    /// photos whose day is not worked out yet goes through all of them.
    #[test]
    fn the_day_filter_finds_days_through_their_index() {
        let mut conn = Connection::open_in_memory().unwrap();
        migrate(&mut conn).unwrap();
        let (clause, values) = day_filter(Some("2026-10-12"), Some("2026-10-12")).unwrap();
        let sql = format!("EXPLAIN QUERY PLAN SELECT p.id FROM photo p WHERE {clause}");
        let plan: Vec<String> = conn
            .prepare(&sql)
            .unwrap()
            .query_map(params_from_iter(values.iter()), |r| r.get(3))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        for step in [
            "SEARCH p USING INTEGER PRIMARY KEY",
            "SEARCH dy USING COVERING INDEX photo_day_day",
        ] {
            assert!(plan.iter().any(|d| d.contains(step)), "{plan:?}");
        }
    }

    #[test]
    fn an_accepted_photo_with_the_best_score_is_the_cover() {
        let cover = |id, rejected, score| Cover {
            id,
            rejected,
            score,
        };
        // Best first.
        let photos = [
            cover(3, false, Some(0.8)),
            cover(4, false, Some(0.8)),
            cover(1, false, Some(0.0)),
            cover(2, false, None),
            cover(5, false, None),
            cover(6, true, Some(0.9)),
            cover(7, true, None),
        ];
        for (i, a) in photos.iter().enumerate() {
            for (k, b) in photos.iter().enumerate() {
                assert_eq!(a.better_than(b), i < k, "{a:?} {b:?}");
            }
        }
    }
}
