//! The photos the critiques rate highest and lowest.

use std::cmp::Ordering;

use super::{EXAMPLES, Sample};

/// Fewest rated photos to tell the highest from the lowest rated.
pub const MIN_RATED: usize = 4;

/// The highest rated photos, best first, and the lowest rated, worst first;
/// up to [`EXAMPLES`] each, of equal ones the most recent first.
///
/// Only a photo above the average rating is among the highest, and only one
/// below it among the lowest. So none is in both, and photos that are all
/// rated the same are in neither.
pub fn extremes<K>(samples: &[Sample<K>]) -> (Vec<&Sample<K>>, Vec<&Sample<K>>) {
    if samples.len() < MIN_RATED {
        return (Vec::new(), Vec::new());
    }
    // In f64 the average of equal ratings is exactly that rating.
    let mean = samples.iter().map(|s| f64::from(s.rating)).sum::<f64>() / samples.len() as f64;
    let first = |side: Ordering| {
        let mut found: Vec<&Sample<K>> = samples
            .iter()
            .filter(|s| f64::from(s.rating).total_cmp(&mean) == side)
            .collect();
        found.sort_by(|a, b| {
            let worst_first = a.rating.total_cmp(&b.rating);
            let by_rating = match side {
                Ordering::Greater => worst_first.reverse(),
                _ => worst_first,
            };
            by_rating
                .then(b.captured.cmp(&a.captured))
                .then(a.id.cmp(&b.id))
        });
        found.truncate(EXAMPLES);
        found
    };
    (first(Ordering::Greater), first(Ordering::Less))
}
