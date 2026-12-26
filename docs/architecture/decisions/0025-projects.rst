ADR-0025: Projects Suggested from Time and Place
================================================

:Status: Accepted
:Date: 2026-12-25

Context
-------

A photographer thinks in shoots, events and trips. A series is much
smaller: one subject in a few minutes. Photos should be grouped into
projects, by hand and, where that is safe, by the app. A photo may be in
several projects. A photo that is not very likely part of one is in none:
a wrong suggestion is worse than a missing one.

What is known about nearly every photo is when it was taken. Phones and
some cameras also record where. Constraints: offline; nothing the user
decided may ever be undone by the app; 50,000 photos must take well under a
second, because suggestions follow every change of the series; no schema
beyond the two tables of migration 0029.

Decision
--------

**Suggestions are pure logic** in ``core::projects``: photos with their
time, UTC offset, position, series and day go in, groups with a likeliness
come out, whatever the order of the photos. All thresholds are constants
there.

**Real time.** Photos are ordered by the real time they were taken. A photo
without a UTC offset gets the offset of the nearest photo (in local time)
that has one; photos without a long pause between them get the same.

**Outings.** A pause of over 3 hours ends an outing. So does going more
than 25 km during a pause of at least 20 minutes. A series is never
divided. A position of exactly 0°, 0° counts as none.

**Usual places** are areas of about 10 km with photos on at least 6 days:

- home, the one with the most days, when they span two weeks or more;
- any other when its days span six weeks or more, with photos in at least
  one of six of those weeks. A long holiday, or one at the same place every
  year, does not make a usual place; a second home does.

**A trip** is a run of consecutive outings more than 50 km from every usual
place, with at most 60 hours between them and half a year in all. Outings
without a position belong to a trip only between two that have one. The
whole run is one project. While no usual place is known, a run is a trip
only when it is unmistakable: at least 3 days, 20 photos a day on average,
10 on the first and last day, and more than 50 km covered.

**A shoot or an event** is any other outing that stands out: a size of at
least 15, and at least 4 times that of an ordinary day.

- The *size* is the geometric mean of its photos and of the separate
  moments they show (2 seconds apart), so one long burst is no shoot.
- An *ordinary day* is the third busiest of the 6 days before and the 6
  days after, counting only outings within 25 km or without a position. A
  daily studio is ordinary; a shoot every weekend is not.
- Outings of one day that both stand out, at one place, are one event (a
  wedding and its party).

**Likeliness** (0–1) is a sum of log-odds. ``lb`` is the binary logarithm,
and every term is held to a range:

.. code-block:: text

   shoot   lb(size / 30) + 0.8 · lb(size / 8 ordinary days)
           + 0.6 · lb(size per hour / 12) + place - 0.5
   trip    lb(photos / 20) + lb(days) + 0.5 · lb(km / 100)

``place`` goes from 0.5 (every position within 10 km of the middle) to
-0.5, and is 0 without positions. Only groups with a likeliness of 0.75 or
more are suggested.

**Following the suggestions.** ``ProjectService`` compares the stored
projects with a new result in the background, a moment after the series
changed and at the start of the app
(``core::projects::refresh_projects``):

.. list-table::
   :header-rows: 1

   * - Stored project
     - What a refresh does
   * - Suggested, not touched
     - Takes over the suggestion that shares most photos with it, if more
       than half of its own, and keeps its id. Goes when there is none.
   * - The user's (``kept``)
     - Never loses photos. Photos imported since it was made join it when
       they are part of the same shoot or trip, except those the user took
       out. That shoot or trip is not suggested beside it.
   * - Deleted (``dismissed``)
     - Stays hidden, and a suggestion that mostly overlaps it is not made.
       New photos of the same shoot or trip join it there. A suggestion
       that is already shown stays, so undoing a new project made of its
       photos does not remove it.

A shoot or trip is *the same* as a project when, of its photos that were in
the library when the project was made, the project knows more than half, and
they are more than half of what the project is about (its suggested photos,
or all of them when it was made by hand). So photos the user left out do
not come in later, and a collection of favourites from many shoots does not
grow.

**Decisions.** Keeping, naming, or adding or removing photos makes a
suggestion the user's. A removed photo stays in ``project_photo`` as
``removed``. Deleting only hides the project, which makes undo exact. Every
command is one transaction. Deleting a project never touches a photo.

Alternatives Considered
-----------------------

- **Clustering time and place together** (for example DBSCAN). Its
  distances have no meaning to a photographer, it cannot tell everyday life
  from an event, and a result cannot be explained.
- **One project per calendar day or folder.** Says nothing new.
- **Using what the photos show.** Belongs to series; a trip has no common
  look. It would also make suggestions wait for the analysis.
- **Suggesting more, with a confidence shown.** Leaves the sorting out to
  the user, who asked for only what is likely.
- **Making suggestions on demand, without storing them.** An id, a deleted
  suggestion and a removed photo need to be remembered.

Consequences
------------

Positive
~~~~~~~~

- Suggestions need no model and no setting, and appear right after import.
- A refresh can run at any time without risk for the user's projects.

Negative
~~~~~~~~

- The weights were set by hand on made-up libraries and one real shoot. The
  likeliness orders suggestions; it is not a measured probability.
- Without positions there are no trips, and five or more busy days in a row
  look like routine: nothing is suggested.
- Two separate shoots at the same place on one day are one suggestion.
- Usual places need about two weeks of photos. Until then only shoots and
  unmistakable trips are found, and suggestions may change as more photos
  come in.
- The import time has a resolution of one second.

Validation
----------

``core`` tests describe whole libraries: a lone shoot, snapshots, trips, a
second home, a party after midnight, a flight across time zones, a daily
studio, weekly shoots, a year of everything, shuffled input, and 50,000
photos against a time budget. ``app`` tests cover the decisions, ``infra``
tests the storage and a made-up year through the API.
:repo:`crates/infra/examples/eval_projects.rs` prints the suggestions for a
copy of any catalog; 50,000 photos took 15 ms, and a whole refresh on SQLite
about 0.1 s, on an Apple silicon Mac.
