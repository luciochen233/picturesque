-- The day a photo belongs to (docs/architecture/decisions/0024-days.rst)
-- and projects (0025-projects.rst).

-- Derived with the series: the day each dated photo is shown under. It is
-- the local date of the photo's series, except for a shoot that goes on
-- after midnight, which stays with the day it began. A photo without a row
-- (imported a moment ago) is shown under the date of its series.
CREATE TABLE photo_day (
    photo_id    INTEGER PRIMARY KEY REFERENCES photo (id) ON DELETE CASCADE,
    -- `YYYY-MM-DD`.
    day         TEXT NOT NULL
);

CREATE INDEX photo_day_day ON photo_day (day);

-- Photos that belong together beyond one series: a shoot, an event, a trip.
CREATE TABLE project (
    id          INTEGER PRIMARY KEY,
    -- NULL: shown by its place and days.
    name        TEXT,
    -- 0: guessed from time and place, and guessed again as photos arrive.
    -- 1: made, named, changed or kept by the user, whose decisions stay.
    kept        INTEGER NOT NULL DEFAULT 0,
    -- Deleted by the user: hidden, and its photos are not guessed again.
    dismissed   INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- A photo can be in any number of projects.
CREATE TABLE project_photo (
    project_id  INTEGER NOT NULL REFERENCES project (id) ON DELETE CASCADE,
    photo_id    INTEGER NOT NULL REFERENCES photo (id) ON DELETE CASCADE,
    -- 'guess' (from time and place), 'added' or 'removed' (by the user; a
    -- removed photo is not in the project and is not guessed into it again).
    kind        TEXT NOT NULL CHECK (kind IN ('guess', 'added', 'removed')),
    PRIMARY KEY (project_id, photo_id)
) WITHOUT ROWID;

CREATE INDEX project_photo_photo ON project_photo (photo_id);
