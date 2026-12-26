//! The orders of a result list, and the cursors that continue it.

use picturesque_app::library::{PhotoQuery, PhotoSort};
use picturesque_app::ports::catalog::CatalogError;
use rusqlite::types::Value;

use super::query::{DAY_SQL, GROUP_START_SQL, QUALITY_SQL, RUN_SQL};

/// Position of a photo inside its time group, as text that sorts like the
/// hierarchy: subject (people, animals, other), pose, view, camera
/// settings, then capture time (undated photos last). Photos without a
/// series form a group of their own. The space after the capture time
/// sorts before the `.` of a fraction, so a whole second comes first.
pub(super) const LEAF_KEY_SQL: &str = "printf('%020d|%d|%05d|%05d|%s|%s %020d',
    coalesce(sm.series_id, p.id),
    CASE sm.subject WHEN 'person' THEN 0 WHEN 'animal' THEN 1 ELSE 2 END,
    coalesce(sm.pose, 0), coalesce(sm.view, 1), coalesce(sm.settings_tag, ''),
    coalesce(p.captured_local, '~'), p.id)";

/// How a result list is ordered. The orders by capture time go day by day,
/// so the photos of a day are always together; photos without one come last.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Order {
    /// Within a day, series after series (`LEAF_KEY_SQL`).
    Series(Direction),
    /// Within a day, every photo at its own capture time, undated ones of
    /// its series last (`PhotoQuery::flat`).
    Flat(Direction),
    Imported,
    Quality,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Direction {
    OldestFirst,
    NewestFirst,
}

impl Direction {
    pub(super) fn sql(self) -> &'static str {
        match self {
            Self::OldestFirst => "ASC",
            Self::NewestFirst => "DESC",
        }
    }

    /// Compares what comes later in the list with what came before.
    fn later(self) -> &'static str {
        match self {
            Self::OldestFirst => ">",
            Self::NewestFirst => "<",
        }
    }
}

impl Order {
    pub(super) fn of(query: &PhotoQuery) -> Self {
        let direction = match query.sort.unwrap_or_default() {
            PhotoSort::CapturedDesc => Direction::NewestFirst,
            PhotoSort::CapturedAsc => Direction::OldestFirst,
            PhotoSort::ImportedDesc => return Self::Imported,
            PhotoSort::QualityDesc => return Self::Quality,
        };
        if query.flat == Some(true) {
            Self::Flat(direction)
        } else {
            Self::Series(direction)
        }
    }

    /// The `ORDER BY` terms. Needs the joins of `PAGE_FROM` and the column
    /// `quality`.
    pub(super) fn sql(self) -> String {
        match self {
            // Time groups in time order; inside a group, series order.
            Self::Series(direction) => {
                let dir = direction.sql();
                format!(
                    "{DAY_SQL} IS NULL, {DAY_SQL} {dir}, {GROUP_START_SQL} {dir}, \
                     CASE WHEN {GROUP_START_SQL} IS NULL THEN {RUN_SQL} END {dir}, {LEAF_KEY_SQL}"
                )
            }
            Self::Flat(direction) => {
                let dir = direction.sql();
                format!(
                    "{DAY_SQL} IS NULL, {DAY_SQL} {dir}, \
                     p.captured_local IS NULL, p.captured_local {dir}, p.id {dir}"
                )
            }
            Self::Imported => "p.id DESC".into(),
            Self::Quality => "quality IS NULL, quality DESC, p.id DESC".into(),
        }
    }
}

/// A position in a result list: the last row of the previous page.
#[derive(Debug, PartialEq)]
pub(super) enum Cursor {
    /// Series order: the day and the start of the time group (`None` when
    /// undated), and the photo's position key (`LEAF_KEY_SQL`).
    Series {
        day: Option<String>,
        start: Option<String>,
        key: String,
    },
    /// The photo's day and its own capture time.
    Flat {
        day: Option<String>,
        captured: Option<String>,
        id: i64,
    },
    Imported {
        id: i64,
    },
    /// `score` is `None` for photos not analyzed.
    Scored {
        score: Option<f64>,
        id: i64,
    },
}

fn text(value: &str) -> Value {
    Value::Text(value.to_owned())
}

/// SQL for the photos of later days than `day`, or of the same day and
/// matching `rest`; without a day, only for undated photos matching `rest`.
fn after_day(
    day: Option<&str>,
    direction: Direction,
    rest: &str,
    rest_values: Vec<Value>,
) -> (String, Vec<Value>) {
    let Some(day) = day else {
        return (format!("({DAY_SQL} IS NULL AND {rest})"), rest_values);
    };
    let later = direction.later();
    let mut values = vec![text(day), text(day)];
    values.extend(rest_values);
    (
        format!("({DAY_SQL} IS NULL OR {DAY_SQL} {later} ? OR ({DAY_SQL} = ? AND {rest}))"),
        values,
    )
}

impl Cursor {
    pub(super) fn encode(&self) -> String {
        let or_empty = |s: &Option<String>| s.clone().unwrap_or_default();
        match self {
            Self::Series { day, start, key } => {
                format!("g|{}|{}|{key}", or_empty(day), or_empty(start))
            }
            Self::Flat { day, captured, id } => {
                format!("t|{}|{}|{id}", or_empty(day), or_empty(captured))
            }
            Self::Imported { id } => format!("i|{id}"),
            Self::Scored { score, id } => match score {
                Some(score) => format!("s|{score}|{id}"),
                None => format!("s||{id}"),
            },
        }
    }

    pub(super) fn decode(s: &str) -> Option<Self> {
        let known = |s: &str| (!s.is_empty()).then(|| s.to_owned());
        let (kind, rest) = s.split_once('|')?;
        match kind {
            "g" | "t" => {
                let mut parts = rest.splitn(3, '|');
                let (day, time, last) = (parts.next()?, parts.next()?, parts.next()?);
                Some(if kind == "g" {
                    Self::Series {
                        day: known(day),
                        start: known(time),
                        key: last.to_owned(),
                    }
                } else {
                    Self::Flat {
                        day: known(day),
                        captured: known(time),
                        id: last.parse().ok()?,
                    }
                })
            }
            "i" => Some(Self::Imported {
                id: rest.parse().ok()?,
            }),
            "s" => {
                let (score, id) = rest.split_once('|')?;
                Some(Self::Scored {
                    score: if score.is_empty() {
                        None
                    } else {
                        Some(score.parse().ok().filter(|s: &f64| s.is_finite())?)
                    },
                    id: id.parse().ok()?,
                })
            }
            _ => None,
        }
    }

    /// SQL that keeps rows after this cursor in `order`.
    pub(super) fn after(&self, order: Order) -> Result<(String, Vec<Value>), CatalogError> {
        Ok(match (self, order) {
            (Self::Imported { id }, Order::Imported) => {
                ("p.id < ?".into(), vec![Value::Integer(*id)])
            }
            (
                Self::Scored {
                    score: Some(score),
                    id,
                },
                Order::Quality,
            ) => {
                let s = QUALITY_SQL;
                (
                    format!("({s} IS NULL OR {s} < ? OR ({s} = ? AND p.id < ?))"),
                    vec![
                        Value::Real(*score),
                        Value::Real(*score),
                        Value::Integer(*id),
                    ],
                )
            }
            (Self::Scored { score: None, id }, Order::Quality) => (
                format!("({QUALITY_SQL} IS NULL AND p.id < ?)"),
                vec![Value::Integer(*id)],
            ),
            (Self::Series { day, start, key }, Order::Series(direction)) => {
                let (g, later) = (GROUP_START_SQL, direction.later());
                match start {
                    Some(start) => after_day(
                        day.as_deref(),
                        direction,
                        &format!("({g} {later} ? OR ({g} = ? AND {LEAF_KEY_SQL} > ?))"),
                        vec![text(start), text(start), text(key)],
                    ),
                    // Undated photos: by series (or id) in the direction
                    // of the sort.
                    None => {
                        let run: i64 = key
                            .split('|')
                            .next()
                            .and_then(|run| run.parse().ok())
                            .ok_or_else(|| CatalogError::Storage("invalid cursor".into()))?;
                        after_day(
                            day.as_deref(),
                            direction,
                            &format!(
                                "({RUN_SQL} {later} ? OR ({RUN_SQL} = ? AND {LEAF_KEY_SQL} > ?))"
                            ),
                            vec![Value::Integer(run), Value::Integer(run), text(key)],
                        )
                    }
                }
            }
            (Self::Flat { day, captured, id }, Order::Flat(direction)) => {
                let later = direction.later();
                match captured {
                    Some(at) => after_day(
                        day.as_deref(),
                        direction,
                        &format!(
                            "(p.captured_local IS NULL OR p.captured_local {later} ? \
                              OR (p.captured_local = ? AND p.id {later} ?))"
                        ),
                        vec![text(at), text(at), Value::Integer(*id)],
                    ),
                    None => after_day(
                        day.as_deref(),
                        direction,
                        &format!("p.captured_local IS NULL AND p.id {later} ?"),
                        vec![Value::Integer(*id)],
                    ),
                }
            }
            _ => {
                return Err(CatalogError::Storage(
                    "cursor does not match the sort order".into(),
                ));
            }
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cursors_round_trip() {
        let day = Some("2026-10-12".to_owned());
        for c in [
            Cursor::Series {
                day: day.clone(),
                start: Some("2026-10-13T00:30:05.25".into()),
                key: "00000000000000000007|0|00001|00001|45mm f/4 1/250|2026-10-13T00:30:05.25 00000000000000000007".into(),
            },
            Cursor::Series {
                day: None,
                start: None,
                key: "00000000000000000003|2|00000|00001||~ 00000000000000000003".into(),
            },
            Cursor::Flat {
                day: day.clone(),
                captured: Some("2026-10-13T00:30:05.25".into()),
                id: 7,
            },
            Cursor::Flat { day, captured: None, id: 8 },
            Cursor::Flat { day: None, captured: None, id: 9 },
            Cursor::Imported { id: 9 },
            Cursor::Scored {
                score: Some(0.123_456_789_012_345_67),
                id: 4,
            },
            Cursor::Scored { score: None, id: 5 },
        ] {
            assert_eq!(Cursor::decode(&c.encode()), Some(c));
        }
        for bad in [
            "",
            "x|1",
            "s|NaN|1",
            "t|2026-10-12|",
            "t||x",
            "t|||a",
            "g|2026-10-12|a",
        ] {
            assert_eq!(Cursor::decode(bad), None, "{bad}");
        }
    }

    #[test]
    fn a_cursor_continues_only_its_own_order() {
        let query = |sort, flat| PhotoQuery {
            sort,
            flat,
            ..Default::default()
        };
        let flat = Order::of(&query(None, Some(true)));
        let series = Order::of(&query(Some(PhotoSort::CapturedDesc), Some(false)));
        assert_eq!(flat, Order::Flat(Direction::NewestFirst));
        assert_eq!(series, Order::Series(Direction::NewestFirst));
        // Not by time: `flat` has no effect.
        assert_eq!(
            Order::of(&query(Some(PhotoSort::ImportedDesc), Some(true))),
            Order::Imported
        );
        let cursor = Cursor::Flat {
            day: None,
            captured: None,
            id: 1,
        };
        assert!(cursor.after(flat).is_ok());
        assert!(cursor.after(series).is_err());
        assert!(cursor.after(Order::Imported).is_err());
    }
}
