//! The timeline as runs of photos that belong together (`photo_groups`).

use picturesque_app::library::{PhotoGroup, PhotoQuery, PhotoSort};
use picturesque_app::ports::catalog::CatalogError;
use rusqlite::{Connection, params_from_iter};

use super::query::{GROUP_START_SQL, PAGE_FROM, RUN_SQL, filters, where_sql};
use super::{SqliteCatalog, storage};

/// One row per series and per photo without one, in the order of
/// `query::order_by`: photos of a series follow each other there, and what
/// orders them within it plays no part here.
fn groups(conn: &Connection, query: &PhotoQuery) -> Result<Vec<PhotoGroup>, CatalogError> {
    let direction = match query.sort.unwrap_or_default() {
        PhotoSort::CapturedDesc => "DESC",
        PhotoSort::CapturedAsc => "ASC",
        PhotoSort::ImportedDesc | PhotoSort::QualityDesc => {
            return Err(CatalogError::Storage(
                "photos are grouped only in capture order".into(),
            ));
        }
    };
    let (clauses, values) = filters(conn, query)?;
    let sql = format!(
        "SELECT series_id, start, n, likeliness, edited,
                (SELECT count(*) FROM series_member x WHERE x.series_id = runs.series_id)
         FROM (SELECT sm.series_id AS series_id, {RUN_SQL} AS run, min({GROUP_START_SQL}) AS start,
                      count(*) AS n, max(sm.likeliness) AS likeliness,
                      coalesce(max(sm.edited), 0) AS edited
               {PAGE_FROM} {} GROUP BY sm.series_id IS NULL, {RUN_SQL}) runs
         ORDER BY start IS NULL, start {direction},
                  CASE WHEN start IS NULL THEN run END {direction}, run",
        where_sql(&clauses)
    );
    let mut stmt = conn.prepare(&sql).map_err(storage)?;
    let mut rows = stmt
        .query(params_from_iter(values.iter()))
        .map_err(storage)?;
    let mut out: Vec<PhotoGroup> = Vec::new();
    while let Some(row) = rows.next().map_err(storage)? {
        let read = || -> rusqlite::Result<PhotoGroup> {
            let start: Option<String> = row.get(1)?;
            let series_id: Option<i64> = row.get(0)?;
            let count = row.get(2)?;
            Ok(PhotoGroup {
                series_id,
                day: start
                    .as_deref()
                    .map(|s| s.get(..10).unwrap_or(s).to_owned()),
                count,
                size: if series_id.is_some() {
                    row.get(5)?
                } else {
                    count
                },
                likeliness: row.get(3)?,
                edited: row.get(4)?,
                start: start.filter(|_| series_id.is_some()),
            })
        };
        let group = read().map_err(storage)?;
        match out.last_mut() {
            Some(last)
                if last.series_id.is_none()
                    && group.series_id.is_none()
                    && last.day == group.day =>
            {
                last.count += group.count;
                last.size += group.size;
            }
            _ => out.push(group),
        }
    }
    Ok(out)
}

impl SqliteCatalog {
    pub(super) fn photo_groups(&self, query: &PhotoQuery) -> Result<Vec<PhotoGroup>, CatalogError> {
        self.read(|conn| groups(conn, query))
    }
}
