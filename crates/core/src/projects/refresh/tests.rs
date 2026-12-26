use super::{Change, Membership, StoredProject, refresh_projects};
use crate::photo::PhotoId;
use crate::projects::made_up::{HOME, Library, at, north};

const GUESS: Membership = Membership::Guess;
const ADDED: Membership = Membership::Added;
const REMOVED: Membership = Membership::Removed;

fn project(id: i64, kept: bool, photos: &[(&[i64], Membership)]) -> StoredProject {
    StoredProject {
        id,
        kept,
        dismissed: false,
        created: 10,
        photos: photos
            .iter()
            .flat_map(|(ids, kind)| ids.iter().map(|id| (PhotoId(*id), *kind)))
            .collect(),
    }
}

fn ids(photos: &[i64]) -> Vec<PhotoId> {
    photos.iter().map(|id| PhotoId(*id)).collect()
}

/// A shoot of 100 photos (ids 1–100) that was there before every project,
/// and `more` photos of it that came in later.
fn shoot(more: usize) -> Library {
    let mut library = Library::default();
    library.shoot(100, at(0, 10.0), 60.0, north(HOME));
    let later = library.shoot(more, at(0, 10.2), 60.0, north(HOME));
    for id in later {
        library.photos[id as usize - 1].imported = 20;
    }
    library
}

fn range(from: i64, to: i64) -> Vec<i64> {
    (from..=to).collect()
}

fn update(id: i64, add: &[i64], remove: &[i64]) -> Change {
    Change::Update {
        id,
        add: ids(add),
        remove: ids(remove),
    }
}

/// The changes, with the photos of each in id order.
fn refresh(library: &Library, stored: &[StoredProject]) -> Vec<Change> {
    let mut changes = refresh_projects(&library.photos, stored);
    for change in &mut changes {
        match change {
            Change::Create(photos) => photos.sort(),
            Change::Update { add, remove, .. } => {
                add.sort();
                remove.sort();
            }
            Change::Forget(_) => {}
        }
    }
    changes
}

#[test]
fn a_new_suggestion_is_created_once() {
    let library = shoot(0);
    let all = range(1, 100);
    assert_eq!(refresh(&library, &[]), [Change::Create(ids(&all))]);
    assert_eq!(
        refresh(&library, &[project(1, false, &[(&all, GUESS)])]),
        []
    );
}

#[test]
fn an_untouched_suggestion_follows_the_new_result() {
    // Photos join, also far more than there were.
    for more in [10, 900] {
        let library = shoot(more);
        let old = project(1, false, &[(&range(1, 100), GUESS)]);
        let joined = range(101, 100 + more as i64);
        assert_eq!(refresh(&library, &[old]), [update(1, &joined, &[])]);
    }
    // One photo is not part of it any more.
    let library = shoot(0);
    let mut had = range(1, 100);
    had.push(999);
    let old = project(1, false, &[(&had, GUESS)]);
    assert_eq!(refresh(&library, &[old]), [update(1, &[], &[999])]);
    // Not likely any more: it goes.
    let mut small = Library::default();
    small.shoot(5, at(0, 10.0), 5.0, north(HOME));
    let old = project(1, false, &[(&range(1, 5), GUESS)]);
    assert_eq!(refresh(&small, &[old]), [Change::Forget(1)]);
}

#[test]
fn of_two_old_suggestions_the_nearest_keeps_its_id() {
    let library = shoot(0);
    let old = [
        project(1, false, &[(&range(1, 30), GUESS)]),
        project(2, false, &[(&range(31, 100), GUESS)]),
    ];
    assert_eq!(
        refresh(&library, &old),
        [update(2, &range(1, 30), &[]), Change::Forget(1)]
    );
    // Mostly other photos: not the same project.
    let mut other = range(1, 40);
    other.extend(range(900, 950));
    let old = project(3, false, &[(&other, GUESS)]);
    assert_eq!(
        refresh(&library, &[old]),
        [Change::Create(ids(&range(1, 100))), Change::Forget(3)]
    );
}

#[test]
fn new_photos_join_a_kept_project_but_removed_ones_do_not_return() {
    let library = shoot(30);
    let kept = project(
        1,
        true,
        &[
            (&range(1, 80), GUESS),
            (&range(81, 100), REMOVED),
            (&[101], REMOVED),
        ],
    );
    assert_eq!(
        refresh(&library, &[kept]),
        [update(1, &range(102, 130), &[])]
    );
    // Even when most of a shoot was taken out, the rest is not suggested
    // as another project.
    let kept = project(
        1,
        true,
        &[(&range(1, 20), GUESS), (&range(21, 100), REMOVED)],
    );
    assert_eq!(refresh(&shoot(0), &[kept]), []);
}

#[test]
fn a_shoot_kept_during_its_import_gets_the_rest() {
    let library = shoot(900);
    let kept = project(1, true, &[(&range(1, 100), GUESS)]);
    assert_eq!(
        refresh(&library, &[kept]),
        [update(1, &range(101, 1000), &[])]
    );
}

#[test]
fn a_kept_project_never_loses_photos() {
    let mut library = Library::default();
    library.shoot(5, at(0, 10.0), 5.0, north(HOME));
    let kept = project(1, true, &[(&range(1, 5), GUESS)]);
    assert_eq!(refresh(&library, &[kept]), []);
}

#[test]
fn photos_the_user_left_out_do_not_join_later() {
    // 70 of the 100 photos, chosen by hand; ten more came in since.
    let library = shoot(10);
    let own = project(1, true, &[(&range(1, 70), ADDED)]);
    assert_eq!(
        refresh(&library, &[own]),
        [update(1, &range(101, 110), &[])]
    );
    // A few photos of the shoot are something else: it is suggested beside.
    let own = project(1, true, &[(&range(1, 6), ADDED)]);
    assert_eq!(
        refresh(&library, &[own]),
        [Change::Create(ids(&range(1, 110)))]
    );
}

#[test]
fn a_collection_from_many_shoots_does_not_grow() {
    // 60 photos of this shoot, and 200 of others.
    let library = shoot(10);
    let mut photos = range(1, 60);
    photos.extend(range(1001, 1200));
    let own = project(1, true, &[(&photos, ADDED)]);
    assert_eq!(
        refresh(&library, &[own]),
        [Change::Create(ids(&range(1, 110)))]
    );
    // When it holds the whole shoot already, there is nothing to suggest.
    let mut photos = range(1, 110);
    photos.extend(range(1001, 1200));
    let own = project(1, true, &[(&photos, ADDED)]);
    assert_eq!(refresh(&library, &[own]), []);
}

#[test]
fn a_suggestion_the_user_made_a_project_of_goes() {
    let library = shoot(0);
    let all = range(1, 100);
    let stored = [
        project(1, false, &[(&all, GUESS)]),
        project(2, true, &[(&all, ADDED)]),
    ];
    assert_eq!(refresh(&library, &stored), [Change::Forget(1)]);
}

#[test]
fn a_dismissed_project_is_not_suggested_again() {
    let dismissed = |kept, photos: &[(&[i64], Membership)]| StoredProject {
        dismissed: true,
        ..project(1, kept, photos)
    };
    let all = range(1, 100);
    for kept in [false, true] {
        let old = dismissed(kept, &[(&all, GUESS)]);
        assert_eq!(
            refresh(&shoot(0), std::slice::from_ref(&old)),
            [],
            "kept: {kept}"
        );
        // More photos of it join it, hidden as it is.
        assert_eq!(
            refresh(&shoot(300), &[old]),
            [update(1, &range(101, 400), &[])],
            "kept: {kept}"
        );
    }
    // A small part of the shoot was dismissed: the shoot is something else.
    let part = dismissed(false, &[(&range(1, 20), GUESS)]);
    assert_eq!(refresh(&shoot(0), &[part]), [Change::Create(ids(&all))]);
}

#[test]
fn undoing_a_new_project_leaves_the_suggestion_it_was_made_of() {
    let library = shoot(0);
    let all = range(1, 100);
    let undone = StoredProject {
        dismissed: true,
        ..project(2, true, &[(&all, ADDED)])
    };
    let stored = [project(1, false, &[(&all, GUESS)]), undone];
    assert_eq!(refresh(&library, &stored), []);
}

#[test]
fn the_order_of_projects_and_photos_does_not_matter() {
    let mut library = shoot(50);
    let mut stored = vec![
        project(1, false, &[(&range(1, 60), GUESS)]),
        project(2, false, &[(&range(41, 100), GUESS)]),
        project(3, true, &[(&range(1, 9), ADDED)]),
    ];
    let expected = refresh(&library, &stored);
    library.photos.reverse();
    stored.reverse();
    assert_eq!(refresh(&library, &stored), expected);
    // Equally near: the older one stays.
    let mut joined = range(61, 150);
    joined.sort_unstable();
    assert_eq!(expected, [update(1, &joined, &[]), Change::Forget(2)]);
}
