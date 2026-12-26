//! The camera and lens names of a photo query, as photos store them.

use picturesque_app::library::PhotoQuery;
use picturesque_app::ports::catalog::CatalogError;
use picturesque_core::metadata::Camera;
use picturesque_core::names::name_matches;
use rusqlite::Connection;
use rusqlite::types::Value;

use super::storage;

/// A camera's make and model as stored (either may be missing).
type Spelling = (Option<String>, Option<String>);

/// The stored names a query's camera and lens filters stand for. Worked out
/// once per query, from the indexes: files spell one camera in different
/// ways, and comparing names is not for SQL.
#[derive(Debug, Default)]
pub(super) struct Names {
    /// Every spelling of `PhotoQuery::camera`.
    cameras: Option<Vec<Spelling>>,
    /// Every camera `PhotoQuery::camera_name` finds.
    named_cameras: Option<Vec<Spelling>>,
    /// Every lens `PhotoQuery::lens_name` finds.
    named_lenses: Option<Vec<String>>,
}

impl Names {
    pub(super) fn of(conn: &Connection, query: &PhotoQuery) -> Result<Self, CatalogError> {
        let mut names = Self::default();
        if let Some(camera) = &query.camera {
            let label = Camera::new(&camera.make, &camera.model).display_name();
            names.cameras = Some(cameras(conn, |name| name == label)?);
        }
        if let Some(wanted) = &query.camera_name {
            names.named_cameras = Some(cameras(conn, |name| name_matches(name, wanted))?);
        }
        if let Some(wanted) = &query.lens_name {
            names.named_lenses = Some(lenses(conn, |name| name_matches(name, wanted))?);
        }
        Ok(names)
    }

    /// Conditions on photo `p`, with their parameters.
    pub(super) fn filters(&self) -> Vec<(String, Vec<Value>)> {
        [&self.cameras, &self.named_cameras]
            .into_iter()
            .flatten()
            .map(|spellings| camera_filter(spellings))
            .chain(self.named_lenses.as_ref().map(|lenses| {
                let marks = vec!["?"; lenses.len()].join(", ");
                let lenses = lenses.iter().cloned().map(Value::Text);
                (format!("p.lens IN ({marks})"), lenses.collect())
            }))
            .collect()
    }
}

/// Any of these cameras (none: no photo matches).
fn camera_filter(spellings: &[Spelling]) -> (String, Vec<Value>) {
    let text = |v: &Option<String>| v.clone().map_or(Value::Null, Value::Text);
    if spellings.is_empty() {
        return ("0".to_owned(), Vec::new());
    }
    let any = vec!["(p.camera_make IS ? AND p.camera_model IS ?)"; spellings.len()];
    (
        format!("({})", any.join(" OR ")),
        spellings
            .iter()
            .flat_map(|(make, model)| [text(make), text(model)])
            .collect(),
    )
}

/// The stored make and model of every camera whose displayed name is
/// `wanted`. Read from the camera index, so it costs one row per distinct
/// camera.
fn cameras(
    conn: &Connection,
    wanted: impl Fn(&str) -> bool,
) -> Result<Vec<Spelling>, CatalogError> {
    let mut stmt = conn
        .prepare_cached(
            "SELECT camera_make, camera_model FROM photo
             WHERE camera_make IS NOT NULL OR camera_model IS NOT NULL
             GROUP BY camera_make, camera_model",
        )
        .map_err(storage)?;
    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, Option<String>>(0)?,
                r.get::<_, Option<String>>(1)?,
            ))
        })
        .map_err(storage)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(storage)?;
    Ok(rows
        .into_iter()
        .filter(|(make, model)| {
            let camera = Camera::new(
                make.as_deref().unwrap_or_default(),
                model.as_deref().unwrap_or_default(),
            );
            wanted(&camera.display_name())
        })
        .collect())
}

/// The same for lenses.
fn lenses(conn: &Connection, wanted: impl Fn(&str) -> bool) -> Result<Vec<String>, CatalogError> {
    let mut stmt = conn
        .prepare_cached("SELECT DISTINCT lens FROM photo WHERE lens IS NOT NULL")
        .map_err(storage)?;
    let mut lenses = stmt
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(storage)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(storage)?;
    lenses.retain(|name| wanted(name));
    Ok(lenses)
}
