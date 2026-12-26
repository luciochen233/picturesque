//! Projects on SQLite (ADR-0025).

use std::collections::BTreeMap;

use chrono::{FixedOffset, NaiveDate, NaiveDateTime};
use picturesque_app::library::PhotoQuery;
use picturesque_app::ports::catalog::CatalogError;
use picturesque_app::ports::projects::{
    ProjectId, ProjectStore, ProjectStoreError, ProjectSummary,
};
use picturesque_core::metadata::{CaptureTime, GeoPoint};
use picturesque_core::photo::PhotoId;
use picturesque_core::projects::{Change, Membership, ProjectPhoto, StoredProject};
use rusqlite::{Connection, OptionalExtension, Transaction, params};

use super::photos::TIME_FORMAT;
use super::query::{DAY_SQL, PAGE_FROM};
use super::{SqliteCatalog, storage};

mod summaries;
use summaries::summaries;

/// SQL for the photos of an id list, given as one JSON parameter: a
/// selection can hold more photos than a statement takes parameters.
const CHOSEN: &str = "SELECT value FROM json_each(?2)";

impl ProjectStore for SqliteCatalog {
    fn project_photos(&self) -> Result<Vec<ProjectPhoto>, CatalogError> {
        self.read(|conn| {
            let mut stmt = conn
                .prepare(&format!(
                    "SELECT p.id, p.captured_local, p.captured_offset_s, p.gps_lat, p.gps_lon,
                            sm.series_id, {DAY_SQL}, unixepoch(p.imported_at) {PAGE_FROM}"
                ))
                .map_err(storage)?;
            stmt.query_map([], |r| {
                let local: Option<String> = r.get(1)?;
                let local = local.and_then(|l| NaiveDateTime::parse_from_str(&l, TIME_FORMAT).ok());
                let offset: Option<i32> = r.get(2)?;
                let (lat, lon): (Option<f64>, Option<f64>) = (r.get(3)?, r.get(4)?);
                let day: Option<String> = r.get(6)?;
                Ok(ProjectPhoto {
                    id: PhotoId(r.get(0)?),
                    taken: local
                        .map(|l| CaptureTime::new(l, offset.and_then(FixedOffset::east_opt))),
                    location: lat.zip(lon).and_then(|(lat, lon)| GeoPoint::new(lat, lon)),
                    series: r.get::<_, Option<i64>>(5)?.map(PhotoId),
                    day: day.and_then(|d| NaiveDate::parse_from_str(&d, "%Y-%m-%d").ok()),
                    imported: r.get::<_, Option<i64>>(7)?.unwrap_or(0),
                })
            })
            .map_err(storage)?
            .collect::<Result<_, _>>()
            .map_err(storage)
        })
    }

    fn stored_projects(&self) -> Result<Vec<StoredProject>, CatalogError> {
        self.read(|conn| {
            let mut stmt = conn
                .prepare_cached(
                    "SELECT id, kept, dismissed, unixepoch(created_at) FROM project ORDER BY id",
                )
                .map_err(storage)?;
            let mut projects: BTreeMap<ProjectId, StoredProject> = stmt
                .query_map([], |r| {
                    Ok(StoredProject {
                        id: r.get(0)?,
                        kept: r.get(1)?,
                        dismissed: r.get(2)?,
                        created: r.get::<_, Option<i64>>(3)?.unwrap_or(0),
                        photos: Vec::new(),
                    })
                })
                .map_err(storage)?
                .map(|p| p.map(|p| (p.id, p)))
                .collect::<Result<_, _>>()
                .map_err(storage)?;
            let mut stmt = conn
                .prepare_cached("SELECT project_id, photo_id, kind FROM project_photo")
                .map_err(storage)?;
            let mut rows = stmt.query([]).map_err(storage)?;
            while let Some(r) = rows.next().map_err(storage)? {
                let id: ProjectId = r.get(0).map_err(storage)?;
                let kind: String = r.get(2).map_err(storage)?;
                let kind = match kind.as_str() {
                    "guess" => Membership::Guess,
                    "removed" => Membership::Removed,
                    _ => Membership::Added,
                };
                if let Some(project) = projects.get_mut(&id) {
                    let photo = PhotoId(r.get(1).map_err(storage)?);
                    project.photos.push((photo, kind));
                }
            }
            Ok(projects.into_values().collect())
        })
    }

    fn apply_changes(
        &self,
        changes: &[Change],
        after: ProjectId,
    ) -> Result<Vec<ProjectId>, CatalogError> {
        let mut conn = self.conn();
        let tx = conn.transaction().map_err(storage)?;
        let mut created = Vec::new();
        // New projects first: none gets the id of one that goes.
        for change in changes {
            if let Change::Create(photos) = change {
                let id = next_id(&tx, after)?;
                tx.execute("INSERT INTO project (id) VALUES (?1)", [id])
                    .map_err(storage)?;
                guess(&tx, id, photos)?;
                created.push(id);
            }
        }
        for change in changes {
            match change {
                Change::Create(_) => {}
                Change::Update { id, add, remove } => {
                    guess(&tx, *id, add)?;
                    tx.execute(
                        &format!(
                            "DELETE FROM project_photo WHERE project_id = ?1 AND kind = 'guess'
                               AND photo_id IN ({CHOSEN})"
                        ),
                        params![id, json(remove)?],
                    )
                    .map_err(storage)?;
                }
                Change::Forget(id) => {
                    tx.execute(
                        "DELETE FROM project WHERE id = ?1 AND NOT kept AND NOT dismissed",
                        [id],
                    )
                    .map_err(storage)?;
                }
            }
        }
        tx.commit().map_err(storage)?;
        Ok(created)
    }

    fn projects(&self, filter: Option<&PhotoQuery>) -> Result<Vec<ProjectSummary>, CatalogError> {
        self.read(|conn| summaries(conn, filter, None))
    }

    fn project(&self, id: ProjectId) -> Result<ProjectSummary, ProjectStoreError> {
        let found = self.read(|conn| summaries(conn, None, Some(id)))?;
        let found = found.into_iter().next();
        found.ok_or(ProjectStoreError::NoProject(id))
    }

    fn create_project(
        &self,
        name: Option<&str>,
        photos: &[PhotoId],
        whole_series: bool,
        after: ProjectId,
    ) -> Result<ProjectId, ProjectStoreError> {
        self.change(|tx| {
            let photos = chosen(tx, photos, whole_series)?;
            let id = next_id(tx, after)?;
            tx.execute(
                "INSERT INTO project (id, name, kept) VALUES (?1, ?2, 1)",
                params![id, name],
            )
            .map_err(storage)?;
            add(tx, id, &photos)?;
            Ok(id)
        })
    }

    fn rename_project(&self, id: ProjectId, name: Option<&str>) -> Result<(), ProjectStoreError> {
        self.change(|tx| {
            keep(tx, id)?;
            tx.execute(
                "UPDATE project SET name = ?2 WHERE id = ?1",
                params![id, name],
            )
            .map_err(storage)?;
            Ok(())
        })
    }

    fn keep_project(&self, id: ProjectId) -> Result<(), ProjectStoreError> {
        self.change(|tx| keep(tx, id))
    }

    fn set_dismissed(&self, id: ProjectId, dismissed: bool) -> Result<(), ProjectStoreError> {
        self.change(|tx| {
            let found = tx
                .execute(
                    "UPDATE project SET dismissed = ?2 WHERE id = ?1",
                    params![id, dismissed],
                )
                .map_err(storage)?;
            match found {
                0 => Err(ProjectStoreError::NoProject(id)),
                _ => Ok(()),
            }
        })
    }

    fn add_to_project(
        &self,
        id: ProjectId,
        photos: &[PhotoId],
        whole_series: bool,
    ) -> Result<Vec<PhotoId>, ProjectStoreError> {
        self.change(|tx| {
            keep(tx, id)?;
            let photos = chosen(tx, photos, whole_series)?;
            Ok(add(tx, id, &photos)?)
        })
    }

    fn remove_from_project(
        &self,
        id: ProjectId,
        photos: &[PhotoId],
        whole_series: bool,
    ) -> Result<Vec<PhotoId>, ProjectStoreError> {
        self.change(|tx| {
            keep(tx, id)?;
            let photos = chosen(tx, photos, whole_series)?;
            Ok(ids(
                tx,
                &format!(
                    "UPDATE project_photo SET kind = 'removed' WHERE project_id = ?1
                       AND kind <> 'removed' AND photo_id IN ({CHOSEN}) RETURNING photo_id"
                ),
                id,
                &photos,
            )?)
        })
    }

    fn photo_projects(
        &self,
        photos: &[PhotoId],
    ) -> Result<Vec<(ProjectId, u32)>, ProjectStoreError> {
        let mut missing = None;
        let found = self.read(|conn| {
            missing = missing_photo(conn, photos)?;
            let mut stmt = conn
                .prepare_cached(
                    "SELECT pp.project_id, count(*) FROM project_photo pp
                     JOIN project pr ON pr.id = pp.project_id
                     WHERE NOT pr.dismissed AND pp.kind <> 'removed'
                       AND pp.photo_id IN (SELECT value FROM json_each(?1))
                     GROUP BY 1 ORDER BY 1",
                )
                .map_err(storage)?;
            stmt.query_map([json(photos)?], |r| Ok((r.get(0)?, r.get(1)?)))
                .map_err(storage)?
                .collect::<Result<_, _>>()
                .map_err(storage)
        })?;
        match missing {
            Some(photo) => Err(ProjectStoreError::NoPhoto(photo)),
            None => Ok(found),
        }
    }
}

impl SqliteCatalog {
    /// Runs one change in a transaction; when it fails, nothing is changed.
    fn change<T>(
        &self,
        f: impl FnOnce(&Transaction<'_>) -> Result<T, ProjectStoreError>,
    ) -> Result<T, ProjectStoreError> {
        let mut conn = self.conn();
        let tx = conn.transaction().map_err(storage)?;
        let done = f(&tx)?;
        tx.commit().map_err(storage)?;
        Ok(done)
    }
}

fn json(ids: &[PhotoId]) -> Result<String, CatalogError> {
    let ids: Vec<i64> = ids.iter().map(|id| id.0).collect();
    serde_json::to_string(&ids).map_err(storage)
}

fn next_id(tx: &Transaction<'_>, after: ProjectId) -> Result<ProjectId, CatalogError> {
    let sql = "SELECT max(coalesce(max(id), 0), ?1) + 1 FROM project";
    tx.query_row(sql, [after], |r| r.get(0)).map_err(storage)
}

/// Makes a project that is not deleted the user's.
fn keep(tx: &Transaction<'_>, id: ProjectId) -> Result<(), ProjectStoreError> {
    let sql = "UPDATE project SET kept = 1 WHERE id = ?1 AND NOT dismissed";
    match tx.execute(sql, [id]).map_err(storage)? {
        0 => Err(ProjectStoreError::NoProject(id)),
        _ => Ok(()),
    }
}

/// Photos of the catalog join a project as guesses; what is known about a
/// photo there stays.
fn guess(tx: &Transaction<'_>, id: ProjectId, photos: &[PhotoId]) -> Result<(), CatalogError> {
    tx.execute(
        &format!(
            "INSERT OR IGNORE INTO project_photo (project_id, photo_id, kind)
             SELECT ?1, id, 'guess' FROM photo WHERE id IN ({CHOSEN})"
        ),
        params![id, json(photos)?],
    )
    .map_err(storage)?;
    Ok(())
}

/// The user adds photos to a project; returns those that were not in it.
fn add(
    tx: &Transaction<'_>,
    id: ProjectId,
    photos: &[PhotoId],
) -> Result<Vec<PhotoId>, CatalogError> {
    let sql = format!(
        "INSERT INTO project_photo (project_id, photo_id, kind)
         SELECT ?1, value, 'added' FROM ({CHOSEN}) WHERE true
         ON CONFLICT (project_id, photo_id) DO UPDATE SET kind = 'added'
             WHERE kind = 'removed'
         RETURNING photo_id"
    );
    ids(tx, &sql, id, photos)
}

/// Runs a statement on a project and photos that returns photo ids; sorted.
fn ids(
    tx: &Transaction<'_>,
    sql: &str,
    id: ProjectId,
    photos: &[PhotoId],
) -> Result<Vec<PhotoId>, CatalogError> {
    let mut stmt = tx.prepare_cached(sql).map_err(storage)?;
    let rows = stmt
        .query_map(params![id, json(photos)?], |r| Ok(PhotoId(r.get(0)?)))
        .map_err(storage)?;
    let mut ids: Vec<PhotoId> = rows.collect::<Result<_, _>>().map_err(storage)?;
    ids.sort_unstable();
    Ok(ids)
}

/// The first of `photos` that is not in the catalog.
fn missing_photo(conn: &Connection, photos: &[PhotoId]) -> Result<Option<PhotoId>, CatalogError> {
    conn.query_row(
        "SELECT value FROM json_each(?1) WHERE value NOT IN (SELECT id FROM photo) LIMIT 1",
        [json(photos)?],
        |r| Ok(PhotoId(r.get(0)?)),
    )
    .optional()
    .map_err(storage)
}

/// `photos`, once all of them are known, and with `whole_series` the other
/// photos of their series.
fn chosen(
    tx: &Transaction<'_>,
    photos: &[PhotoId],
    whole_series: bool,
) -> Result<Vec<PhotoId>, ProjectStoreError> {
    if let Some(missing) = missing_photo(tx, photos)? {
        return Err(ProjectStoreError::NoPhoto(missing));
    }
    let mut chosen = photos.to_vec();
    if whole_series {
        let mut stmt = tx
            .prepare_cached(
                "SELECT photo_id FROM series_member WHERE series_id IN
                   (SELECT series_id FROM series_member
                    WHERE photo_id IN (SELECT value FROM json_each(?1)))",
            )
            .map_err(storage)?;
        let rows = stmt
            .query_map([json(photos)?], |r| Ok(PhotoId(r.get(0)?)))
            .map_err(storage)?;
        for id in rows {
            chosen.push(id.map_err(storage)?);
        }
    }
    chosen.sort_unstable();
    chosen.dedup();
    Ok(chosen)
}
