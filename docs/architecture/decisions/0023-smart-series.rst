ADR-0023: Series from Shooting Rhythm and Content
=================================================

:Status: Accepted; changes the default grouping of
   :doc:`ADR-0019 <0019-hierarchical-series>`, which stays as an option
:Date: 2026-12-25

Context
-------

ADR-0019 starts a new series after a fixed pause (10 minutes) and splits it
by subject, pose, view and camera settings. A fixed pause fits no shoot: at
an event without a break, one series holds everything (147 photos of a
6-minute shoot were one series); a short limit breaks slow work into
pieces. The grouping also gave no hint of how sure it was, and a wrong
result could only be corrected photo by photo.

Constraints: offline; no new model; photos not analyzed yet degrade the
grouping but never fail it; a regroup of the whole library runs after every
change, so 10,000 photos must stay well under a second.

Decision
--------

**One score per pair of neighbours.** Every two consecutive dated photos get
the log-odds that they belong together, from three terms:

.. code-block:: text

   with CLIP      0.2 - 1.5 · t + 2.2 · c + 2.0 · h
   without CLIP   0.2 - 1.5 · t + 3.6 · h
   without hash   0.2 - 1.5 · t + 3.4 · c
   neither        0.2 - 1.5 · t + 1.2

- ``t = ln(gap / usual)``. ``usual`` separates the short from the long
  pauses among the 30 on either side (Otsu's method on the logarithms), held
  to 0.5–30 s. When the pauses are all of one kind it lies above them.
- ``c``: how alike the CLIP embeddings are, relative to how alike the photos
  of this part of the shoot are anyway (a wedding's photos all look alike).
  The three photos before and the two after count, so one odd frame does
  not break a series.
- ``h``: the same photos compared by perceptual hash, relative to 24 bits.

A pair with a probability of at least one half stays together. ``tightness``
(0–100, default 50) moves that bound by up to 2 log-odds either way.

**Limits that nothing bridges.** A pause above ``group_gap_seconds`` and a
jump above ``gps_jump_m`` always end a series. The rhythm is measured
between such limits. Split and join corrections on single photos still win.

**One leaf.** A smart series is one frame with one best photo; its photos
are not split by pose, view or settings.

**Likeliness.** A series' likeliness is midway between the weakest and the
average probability of its neighbours. It describes the photos, so neither
``tightness`` nor corrections change it, and a hand-made series is judged
the same way.

**Series made by hand.** Merging and splitting store, per photo, the key of
a hand-made series (``series_assignment``, migration 0028). Those photos
leave the automatic grouping, in both modes, and form one series each. Two
automatic photos never join across them. Rhythm is still measured over all
photos, so an edit never changes other series. ``merge_series``,
``split_series``, ``reset_series`` and ``assign_series`` return where the
photos were and are, which is all that undo and redo need. A split without
a given place cuts where the two parts differ most in content, with the
pauses as support.

**A choice of mode.** ``series.grouping`` is ``smart`` (default, also for
existing catalogs) or ``pause``, which is ADR-0019 unchanged.

Alternatives Considered
-----------------------

- **A shorter fixed pause.** Right for one shoot, wrong for the next.
- **Clustering by content alone.** Photos of one place taken an hour apart
  would share a series, and time is the strongest signal.
- **A trained model.** There is no labelled data, and the reasons for a
  boundary could not be explained.
- **Storing merges as corrections between neighbours.** Cannot express a
  series whose photos are not next to each other, and needs a correction on
  every photo between them.

Consequences
------------

Positive
~~~~~~~~

- Bursts and pauses are recognized without a setting, at any pace.
- Uncertain series can be shown as such, and fixed in one step.
- Edits are plain data: exact undo, and they survive every regroup.

Negative
~~~~~~~~

- The weights were set by hand and checked on one real shoot of 147 photos.
  The likeliness orders series by certainty; it is not a measured
  probability.
- Grouping can shift while photos are being analyzed, because content counts
  only once it is known.
- Existing catalogs are regrouped on the first start.
- Cameras that store whole seconds hide the pace of a burst; a gap of 0 is
  taken as 0.3 s, and boundaries inside fast work may be missed.

Validation
----------

``core`` tests cover the rhythm, the content terms, corrections, hand-made
series and the smart split, and hold 10,000 photos with embeddings to a time
budget. ``app`` tests cover merging, splitting, resetting and undo. ``infra``
tests compare ``photo_groups`` with the paged timeline.
:repo:`crates/infra/examples/eval_grouping.rs` prints the series of a copy
of any catalog.
