//! The projects as they are listed.

use std::collections::BTreeMap;

use picturesque_app::library::PhotoQuery;
use picturesque_app::ports::catalog::CatalogError;
use picturesque_app::ports::projects::{PlaceCount, ProjectId, ProjectSummary};
use picturesque_core::photo::PhotoId;
use rusqlite::{Connection, params_from_iter};

use super::super::filters::filters;
use super::super::query::{DAY_SQL, FROM, PAGE_FROM, where_sql};
use super::super::storage;

/// The projects that are not deleted (or only `one` of them), with their
/// photos matching `filter`.
pub(super) fn summaries(
    conn: &Connection,
    filter: Option<&PhotoQuery>,
    one: Option<ProjectId>,
) -> Result<Vec<ProjectSummary>, CatalogError> {
    let shown = match one {
        Some(id) => format!("NOT pr.dismissed AND pr.id = {id}"),
        None => "NOT pr.dismissed".to_owned(),
    };
    let mut stmt = conn
        .prepare(&format!(
            "SELECT pr.id, pr.name, pr.kept FROM project pr WHERE {shown}"
        ))
        .map_err(storage)?;
    let mut projects: BTreeMap<ProjectId, ProjectSummary> = stmt
        .query_map([], |r| {
            Ok(ProjectSummary {
                id: r.get(0)?,
                name: r.get(1)?,
                kept: r.get(2)?,
                places: Vec::new(),
                first_day: None,
                last_day: None,
                photos: 0,
                series: 0,
                cover: None,
            })
        })
        .map_err(storage)?
        .map(|p| p.map(|p| (p.id, p)))
        .collect::<Result<_, _>>()
        .map_err(storage)?;
    let members = format!(
        "SELECT pp.project_id, pp.photo_id FROM project_photo pp
         JOIN project pr ON pr.id = pp.project_id WHERE pp.kind <> 'removed' AND {shown}"
    );

    let mut stmt = conn
        .prepare(&format!(
            "WITH pp AS ({members})
             SELECT pp.project_id, min({DAY_SQL}), max({DAY_SQL})
             {PAGE_FROM} JOIN pp ON pp.photo_id = p.id GROUP BY 1"
        ))
        .map_err(storage)?;
    let mut rows = stmt.query([]).map_err(storage)?;
    while let Some(r) = rows.next().map_err(storage)? {
        if let Some(project) = projects.get_mut(&r.get(0).map_err(storage)?) {
            project.first_day = r.get(1).map_err(storage)?;
            project.last_day = r.get(2).map_err(storage)?;
        }
    }

    let mut stmt = conn
        .prepare(&format!(
            "WITH pp AS ({members})
             SELECT pp.project_id, p.place_city, p.place_country, count(*)
             FROM pp JOIN photo p ON p.id = pp.photo_id
             WHERE p.place_city IS NOT NULL OR p.place_country IS NOT NULL
             GROUP BY 1, 2, 3 ORDER BY 1, 2, 3"
        ))
        .map_err(storage)?;
    let mut rows = stmt.query([]).map_err(storage)?;
    while let Some(r) = rows.next().map_err(storage)? {
        if let Some(project) = projects.get_mut(&r.get(0).map_err(storage)?) {
            project.places.push(PlaceCount {
                city: r.get(1).map_err(storage)?,
                country: r.get(2).map_err(storage)?,
                photos: r.get(3).map_err(storage)?,
            });
        }
    }

    // Every matching photo counts, not just the shown page or the best of
    // each series.
    let query = PhotoQuery {
        collapse_series: None,
        expanded_series: None,
        cursor: None,
        limit: None,
        sort: None,
        ..filter.cloned().unwrap_or_default()
    };
    let (clauses, values) = filters(conn, &query)?;
    let mut stmt = conn
        .prepare(&format!(
            "WITH m AS (SELECT p.id {FROM} {}),
             pp AS ({members}),
             r AS (SELECT pp.project_id, pp.photo_id, sm.series_id,
                          row_number() OVER (PARTITION BY pp.project_id
                              ORDER BY coalesce(d.flag, '') = 'reject',
                                       ps.score IS NULL, ps.score DESC, pp.photo_id) AS place
                   FROM pp JOIN m ON m.id = pp.photo_id
                   LEFT JOIN decision d ON d.photo_id = pp.photo_id
                   LEFT JOIN photo_score ps ON ps.photo_id = pp.photo_id
                   LEFT JOIN series_member sm ON sm.photo_id = pp.photo_id)
             SELECT project_id, count(*), count(DISTINCT series_id),
                    max(CASE WHEN place = 1 THEN photo_id END)
             FROM r GROUP BY 1",
            where_sql(&clauses)
        ))
        .map_err(storage)?;
    let mut rows = stmt
        .query(params_from_iter(values.iter()))
        .map_err(storage)?;
    while let Some(r) = rows.next().map_err(storage)? {
        if let Some(project) = projects.get_mut(&r.get(0).map_err(storage)?) {
            project.photos = r.get(1).map_err(storage)?;
            project.series = r.get(2).map_err(storage)?;
            project.cover = r.get::<_, Option<i64>>(3).map_err(storage)?.map(PhotoId);
        }
    }
    Ok(projects.into_values().collect())
}
