//! The filters of a photo query as SQL.

use picturesque_app::analysis::technical::TechnicalAnalyzer;
use picturesque_app::library::{CameraKey, NumberRange, PhotoQuery, SeriesFilter};
use picturesque_app::ports::catalog::CatalogError;
use picturesque_core::metadata::Camera;
use picturesque_core::ranking::RejectReason;
use rusqlite::Connection;
use rusqlite::types::Value;

use super::days::day_filter;
use super::query::{AUTO_PICKED_SQL, SUGGESTED_REJECT_SQL};
use super::storage;

/// A camera's make and model as stored (either may be missing).
type Spelling = (Option<String>, Option<String>);

/// The stored make and model of every camera that displays as `camera`
/// does (files spell one camera in different ways). Read from the camera
/// index, so it costs one row per distinct camera.
fn camera_spellings(conn: &Connection, camera: &CameraKey) -> Result<Vec<Spelling>, CatalogError> {
    let label = Camera::new(&camera.make, &camera.model).display_name();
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
            Camera::new(
                make.as_deref().unwrap_or_default(),
                model.as_deref().unwrap_or_default(),
            )
            .display_name()
                == label
        })
        .collect())
}

/// SQL for the filters of `query`, with their parameters, including
/// collapsing series.
pub(super) fn filters(
    conn: &Connection,
    query: &PhotoQuery,
) -> Result<(Vec<String>, Vec<Value>), CatalogError> {
    let spellings = match &query.camera {
        Some(camera) => camera_spellings(conn, camera)?,
        None => Vec::new(),
    };
    let (mut clauses, mut values) = photo_filters(query, &spellings, "p", "d");
    if query.collapse_series == Some(true) {
        // Expanded series stay whole.
        let (inner, inner_values) = photo_filters(query, &spellings, "p2", "d2");
        let expanded = query.expanded_series.as_deref().unwrap_or_default();
        let mut clause = format!("NOT EXISTS ({BETTER_PLACED_SQL}");
        if !expanded.is_empty() {
            clause.push_str(&format!(
                " AND me.series_id NOT IN ({})",
                vec!["?"; expanded.len()].join(", ")
            ));
            values.extend(expanded.iter().map(|id| Value::Integer(*id)));
        }
        for c in &inner {
            clause.push_str(" AND ");
            clause.push_str(c);
        }
        clause.push(')');
        values.extend(inner_values);
        clauses.push(clause);
    }
    Ok((clauses, values))
}

/// The photos (`p2`, decided in `d2`) that a stack shows rather than photo
/// `p`, before any filter: those better placed in the same leaf. The best
/// photo (chosen or ranked) comes first, then the others by rank.
const BETTER_PLACED_SQL: &str = "SELECT 1 FROM series_member me
     JOIN series_member o ON o.leaf_id = me.leaf_id AND o.photo_id <> me.photo_id
         AND ((o.best IS NOT NULL AND me.best IS NULL)
              OR ((o.best IS NULL) = (me.best IS NULL) AND o.rank < me.rank))
     JOIN photo p2 ON p2.id = o.photo_id
     LEFT JOIN decision d2 ON d2.photo_id = p2.id
     WHERE me.photo_id = p.id";

/// SQL for `PhotoSummary::stack_size` of photo `p`, with its parameters.
pub(super) fn stack_size(
    conn: &Connection,
    query: &PhotoQuery,
) -> Result<(String, Vec<Value>), CatalogError> {
    if query.collapse_series != Some(true) {
        return Ok(("0".to_owned(), Vec::new()));
    }
    let spellings = match &query.camera {
        Some(camera) => camera_spellings(conn, camera)?,
        None => Vec::new(),
    };
    let (matching, values) = photo_filters(query, &spellings, "p2", "d2");
    let matching: String = matching.iter().map(|c| format!(" AND {c}")).collect();
    let sql = format!(
        "CASE WHEN EXISTS ({BETTER_PLACED_SQL}{matching}) THEN 0
         ELSE (SELECT count(*) FROM series_member me
               JOIN series_member o ON o.leaf_id = me.leaf_id
               JOIN photo p2 ON p2.id = o.photo_id
               LEFT JOIN decision d2 ON d2.photo_id = p2.id
               WHERE me.photo_id = p.id{matching}) END"
    );
    Ok((sql, [values.clone(), values].concat()))
}

/// SQL for the photo filters of `query`, for the photo table aliased `p`
/// and the decision table aliased `d`. `spellings` are the stored makes and
/// models of the camera filtered by (`camera_spellings`).
fn photo_filters(
    query: &PhotoQuery,
    spellings: &[Spelling],
    p: &str,
    d: &str,
) -> (Vec<String>, Vec<Value>) {
    let mut clauses = Vec::new();
    let mut values = Vec::new();
    let mut add = |clause: &str, vals: Vec<Value>| {
        clauses.push(realias(&realias(clause, "p", p), "d", d));
        values.extend(vals);
    };
    if let Some((clause, vals)) = day_filter(query.from.as_deref(), query.to.as_deref()) {
        add(&clause, vals);
    }
    if let Some(cc) = &query.country_code {
        add("p.place_country_code = ?", vec![Value::Text(cc.clone())]);
    }
    if let Some(city) = &query.city {
        add("p.place_city = ?", vec![Value::Text(city.clone())]);
    }
    if query.camera.is_some() {
        // Every spelling of the camera (none: no photo matches).
        let text = |v: &Option<String>| v.clone().map_or(Value::Null, Value::Text);
        let any: Vec<&str> = spellings
            .iter()
            .map(|_| "(p.camera_make IS ? AND p.camera_model IS ?)")
            .collect();
        if any.is_empty() {
            add("0", Vec::new());
        } else {
            add(
                &format!("({})", any.join(" OR ")),
                spellings
                    .iter()
                    .flat_map(|(make, model)| [text(make), text(model)])
                    .collect(),
            );
        }
    }
    if let Some(lens) = &query.lens {
        add("p.lens = ?", vec![Value::Text(lens.clone())]);
    }
    let flags = query.flags.as_ref().filter(|f| !f.is_empty());
    let auto_picked = query.auto_picked == Some(true);
    let suggested = query.suggested_rejects.as_ref().filter(|r| !r.is_empty());
    if flags.is_some() || auto_picked || suggested.is_some() {
        // Flags and the app's suggestions: photos matching any of them.
        let mut any = Vec::new();
        let mut vals = Vec::new();
        if let Some(flags) = flags {
            let marks = vec!["?"; flags.len()].join(", ");
            any.push(format!("coalesce(d.flag, 'unflagged') IN ({marks})"));
            vals.extend(flags.iter().map(|f| Value::Text(f.as_str().to_owned())));
        }
        if auto_picked {
            any.push(AUTO_PICKED_SQL.to_owned());
        }
        if let Some(reasons) = suggested {
            let marks = vec!["?"; reasons.len()].join(", ");
            any.push(format!("{SUGGESTED_REJECT_SQL} IN ({marks})"));
            vals.extend(reasons.iter().map(|r| {
                let reason: RejectReason = (*r).into();
                Value::Text(reason.as_str().to_owned())
            }));
        }
        add(&format!("({})", any.join(" OR ")), vals);
    }
    for (field, min) in [
        ("sharpness", query.min_sharpness),
        ("exposure", query.min_exposure),
        ("noise", query.min_noise),
    ] {
        if let Some(min) = min {
            add(
                &format!("{} >= ?", score_sql(field)),
                vec![Value::Real(f64::from(min))],
            );
        }
    }
    if let Some(min) = query.min_aesthetic {
        add(
            "(SELECT ps.aesthetic FROM photo_score ps WHERE ps.photo_id = p.id) >= ?",
            vec![Value::Real(f64::from(min))],
        );
    }
    if let Some(min) = query.min_critique {
        add(
            "(SELECT ps.critique FROM photo_score ps WHERE ps.photo_id = p.id) >= ?",
            vec![Value::Real(f64::from(min))],
        );
    }
    if query.hide_closed_eyes == Some(true) {
        add(
            "NOT EXISTS (SELECT 1 FROM photo_score ps WHERE ps.photo_id = p.id AND ps.eyes_closed = 1)",
            Vec::new(),
        );
    }
    if let Some(people) = query.people {
        let with =
            "EXISTS (SELECT 1 FROM photo_score ps WHERE ps.photo_id = p.id AND ps.faces > 0)";
        add(
            &if people {
                with.to_owned()
            } else {
                format!("NOT {with}")
            },
            Vec::new(),
        );
    }
    if let Some(person) = query.person {
        add(
            // The person shown for the id, and everyone merged into them.
            "EXISTS (SELECT 1 FROM person_face pf WHERE pf.photo_id = p.id AND pf.person_id IN
               (SELECT q.id FROM person q, person r
                WHERE r.id = ? AND coalesce(r.merged_into, r.id) IN (q.id, q.merged_into)))",
            vec![Value::Integer(person)],
        );
    }
    for project in query.projects.iter().flatten() {
        add(
            "EXISTS (SELECT 1 FROM project_photo pp WHERE pp.photo_id = p.id
               AND pp.project_id = ? AND pp.kind <> 'removed')",
            vec![Value::Integer(*project)],
        );
    }
    if query.no_project == Some(true) {
        add(
            "p.id NOT IN (SELECT np.photo_id FROM project_photo np
               JOIN project npr ON npr.id = np.project_id
               WHERE np.kind <> 'removed' AND NOT npr.dismissed)",
            Vec::new(),
        );
    }
    if let Some(series) = query.series {
        add(series_sql(series), Vec::new());
    }
    for (value, range) in setting_ranges(query) {
        if let Some(min) = range.min {
            add(&format!("{value} >= ?"), vec![Value::Real(min)]);
        }
        if let Some(max) = range.max {
            add(&format!("{value} <= ?"), vec![Value::Real(max)]);
        }
    }
    if query.best_only == Some(true) {
        add(
            "NOT EXISTS (SELECT 1 FROM series_member bo WHERE bo.photo_id = p.id AND bo.best IS NULL)",
            Vec::new(),
        );
    }
    if let Some(ids) = &query.photo_ids {
        let marks = vec!["?"; ids.len()].join(", ");
        add(
            &format!("p.id IN ({marks})"),
            ids.iter().map(|id| Value::Integer(*id)).collect(),
        );
    }
    if let Some(min) = query.min_rating {
        add(
            "coalesce(d.rating, 0) >= ?",
            vec![Value::Integer(i64::from(min))],
        );
    }
    (clauses, values)
}

/// SQL for the photos `p` that `series` asks for.
fn series_sql(series: SeriesFilter) -> &'static str {
    match series {
        SeriesFilter::InSeries => {
            "EXISTS (SELECT 1 FROM series_member si WHERE si.photo_id = p.id)"
        }
        SeriesFilter::Single => {
            "NOT EXISTS (SELECT 1 FROM series_member si WHERE si.photo_id = p.id)"
        }
        // The series with undecided photos are worked out once, not for
        // each photo.
        SeriesFilter::Undecided => {
            "p.id IN (SELECT si.photo_id FROM series_member si WHERE si.series_id IN
               (SELECT su.series_id FROM series_member su
                LEFT JOIN decision sd ON sd.photo_id = su.photo_id
                WHERE coalesce(sd.flag, 'unflagged') = 'unflagged'))"
        }
        SeriesFilter::Decided => {
            "p.id IN (SELECT si.photo_id FROM series_member si WHERE si.series_id NOT IN
               (SELECT su.series_id FROM series_member su
                LEFT JOIN decision sd ON sd.photo_id = su.photo_id
                WHERE coalesce(sd.flag, 'unflagged') = 'unflagged'))"
        }
    }
}

/// Cameras write a shutter speed up to this much beside the usual one
/// (1/64 s for 1/60 s); the next speed is at least 20% away.
const SHUTTER_ROUNDING: f64 = 0.1;
/// The same for f-numbers (5.66 for f/5.6), whose steps are 12%.
const APERTURE_ROUNDING: f64 = 0.03;
/// Zooms say 69.6 mm at their 70 mm end.
const FOCAL_LENGTH_ROUNDING_MM: f64 = 0.5;

/// The ranges `query` asks for, each with the SQL of the value of photo `p`
/// (NULL when unknown; cameras write 0 for that, for example of a lens
/// without contacts). The ends leave room for how cameras round.
fn setting_ranges(query: &PhotoQuery) -> Vec<(&'static str, NumberRange)> {
    let widened = |r: NumberRange, share: f64, by: f64| NumberRange {
        min: r.min.map(|v| v * (1.0 - share) - by),
        max: r.max.map(|v| v * (1.0 + share) + by),
    };
    [
        (
            "(SELECT coalesce(max(fc.faces), 0) FROM photo_score fc WHERE fc.photo_id = p.id)",
            query.faces,
        ),
        ("nullif(p.iso, 0)", query.iso),
        (
            "(1.0 * nullif(p.exposure_num, 0) / p.exposure_den)",
            query.shutter.map(|r| widened(r, SHUTTER_ROUNDING, 0.0)),
        ),
        (
            "nullif(p.f_number, 0)",
            query.aperture.map(|r| widened(r, APERTURE_ROUNDING, 0.0)),
        ),
        (
            "nullif(p.focal_length_mm, 0)",
            query
                .focal_length
                .map(|r| widened(r, 0.0, FOCAL_LENGTH_ROUNDING_MM)),
        ),
    ]
    .into_iter()
    .filter_map(|(value, range)| Some((value, range?)))
    .collect()
}

/// `sql` with the table alias `from` (as in `p.id`) renamed to `to`. Only
/// whole aliases change: `ap.photo_id` keeps its own alias `ap`.
fn realias(sql: &str, from: &str, to: &str) -> String {
    let pattern = format!("{from}.");
    let mut out = String::with_capacity(sql.len());
    let mut rest = sql;
    while let Some(at) = rest.find(&pattern) {
        let whole = rest[..at]
            .chars()
            .next_back()
            .or_else(|| out.chars().next_back())
            .is_none_or(|c| !(c.is_ascii_alphanumeric() || c == '_'));
        out.push_str(&rest[..at]);
        out.push_str(if whole { to } else { from });
        out.push('.');
        rest = &rest[at + pattern.len()..];
    }
    out.push_str(rest);
    out
}

/// SQL for a technical score of photo `p`; NULL until analyzed (or when
/// analysis failed).
fn score_sql(field: &str) -> String {
    format!(
        "(SELECT json_extract(an.result, '$.{field}') FROM analysis an
          WHERE an.photo_id = p.id AND an.analyzer = '{}')",
        TechnicalAnalyzer::ID.name
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn realias_renames_whole_aliases_only() {
        assert_eq!(
            realias(AUTO_PICKED_SQL, "p", "p2"),
            AUTO_PICKED_SQL.replace("ap.photo_id = p.id", "ap.photo_id = p2.id")
        );
        assert_eq!(
            realias("p.id = d.photo_id", "d", "d2"),
            "p.id = d2.photo_id"
        );
        assert_eq!(realias("(p.x) AND tmp.y", "p", "q"), "(q.x) AND tmp.y");
    }
}
