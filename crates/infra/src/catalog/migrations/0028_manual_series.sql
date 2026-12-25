-- Series made by hand and how likely a series is (docs/architecture/
-- decisions/0023-smart-series.rst).

-- Photos the user merged or split into series of their own; photos with
-- the same key are one series. A decision of the user, kept when series
-- are recomputed. A photo alone under its key is in no series.
CREATE TABLE series_assignment (
    photo_id    INTEGER PRIMARY KEY REFERENCES photo (id) ON DELETE CASCADE,
    group_key   INTEGER NOT NULL
);

-- Derived like the rest of `series_member`: how likely the photos of the
-- series belong together (0-1, NULL for one photo or before the next
-- recompute), and whether the series was made by hand.
ALTER TABLE series_member ADD COLUMN likeliness REAL;
ALTER TABLE series_member ADD COLUMN edited INTEGER NOT NULL DEFAULT 0;
