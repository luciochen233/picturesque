.. _features-compare:

Compare
=======

The compare view helps you find the best shot of a series. The photo you
want to keep so far, **your pick**, stays pinned on the left; on the right
you go through the **candidates**, which are all the other photos of the
series, one by one. When a candidate is better, it becomes the pick and the
comparison goes on from there.

Opening it
----------

In the Library, press **C** (or click **Compare** above the timeline):

- with **two or more photos selected**, those photos are compared;
- otherwise, the whole **series** of the selected photo (or of the photo in
  the loupe) is compared (:ref:`features-series`), each photo with its
  ranking score, for example *90% in series*. It says how the photo does next
  to the others of its series, and so differs from the **Score** in the loupe,
  which compares it with the whole library (:ref:`features-series-score`).

The best photo of the series starts as the pick. The photo you opened the
view from is the first candidate, unless it is the pick itself.

**Home**, at the top left, leads back to the timeline, and so does **Esc**.
Every change is already saved, and the active photo is selected in the
timeline.

.. _features-compare-views:

Preview, Compare and Classic
----------------------------

The switch beside **Home** changes between three ways to look at the same
photo. It is at the same place in each of them:

- **Preview** (**V**) is the loupe, with one large photo and its details
  (:doc:`/features/library`);
- **Compare** (**C**) is the view described on this page;
- **Classic** (**Shift+C**) is Picturesque's original compare view, see
  :ref:`below <features-compare-classic>`.

The active photo stays the same: **V** in Compare shows the candidate in the
preview, and **C** there comes back to it. While series are stacked
(:ref:`features-library-stacks`), **V** goes back to the stack instead, which
shows the best photo; **C** comes back to the candidate all the same. The keys
also work in the timeline. Without a series or a compared selection there is only the preview.
A photo that the filters hide cannot be shown in the preview.

Side by side
------------

This is the layout the view starts with: your pick on the left, a candidate
on the right. The pick does not move while you change the candidate:

- press **←** or **→**, or click the arrows beside the filmstrip. After the
  last candidate comes the first one again, and the other way round;
- swipe sideways over the candidate with two fingers, or drag it;
- click a photo in the **filmstrip** at the bottom. It shows every photo in
  capture order, with your pick and the candidate labelled, and marks for
  the best photo, picks, rejects and ratings.

The top bar says which candidate is shown, for example *5 / 16*.

Press **Enter**, or click **Make this the pick**, when the candidate is the
better one. It moves to the left, your old pick becomes a candidate, and the
next photo appears on the right. When both photos belong to the same series,
the new pick also becomes the best photo of that series, as with **B**.

Four up
-------

**L**, or **Four up** in the top bar, shows your pick at the top left and
three candidates at once. One of them is the active one, with a white
outline. **←** and **→** move it, and the three candidates slide along when
it reaches the last of them. **Enter** makes the active one the pick.

.. _features-compare-flip:

Flip through
------------

**Space**, or **Flip through** in the top bar, shows all candidates one after
another beside your pick, over and over. Small differences, like a blink or
a turned head, stand out this way. Space again stops on the photo shown; an
arrow key stops and moves one photo. In four up, one large candidate is
shown while the photos flip.

The slider sets the speed from 5 to 10 photos per second (8 at first), as do
**[** and **]**. It is remembered. A photo is only shown once it has loaded
completely, so the first round can be slower while previews are being made.
Zoomed in, the candidates are shown from their 2048-pixel previews while they
flip; the full-size image follows when you stop.

Zoom together
-------------

**Z**, or a double-click on the spot to look at, zooms every photo to 100%.
All panes show the same part of their photo (as a fraction of its size), also
when the photos differ in size or orientation. Drag, scroll or press
Shift + arrows in one to move all of them. The zoom and the position stay
while you change the candidate, so you can check focus on the same eye in
each shot.

Decisions
---------

The keys to pick, reject and rate act on the **active** pane, which has a
white outline and a solid label. That is the candidate. Click your pick to
decide on it instead; moving to another candidate makes the candidate active
again. Deciding while photos flip through stops them on the photo decided on.

Rejected photos are dimmed and labelled; picks, stars and the best photo are
shown under each pane. A RAW+JPEG pair is marked **RAW+JPEG** and shows the
file :ref:`pair_view <reference-settings-pair-view>` chooses.

.. _features-compare-classic:

Classic view
------------

**Shift+C**, or **Classic** in the switch, shows two or four photos next to
each other that are all equal: there is no pinned pick. A series is shown
best first. **←** and **→** move the active photo, with a white outline, and
the others slide along; here they stop at the first and the last photo.
**L** changes between 2-up and 4-up, **Z** zooms all photos together, and
**P**, **X**, **U**, **0** – **5** and **B** decide on the active photo. The
photo made the best here is the pick when you change to Compare.

Keys
----

.. list-table::
   :header-rows: 1
   :widths: 30 70

   * - Key
     - Action
   * - ← →, Home / End
     - Previous / next (in a loop), first / last candidate
   * - Enter
     - Make the candidate your pick
   * - Space
     - Flip through the candidates, or stop
   * - [ and ]
     - Flip slower, faster
   * - L
     - Switch between side by side and four up
   * - P or ↑, X or ↓, U
     - Pick, reject, unflag
   * - 0 – 5
     - Rate (0 clears)
   * - B
     - Make the photo the best of its series; again to withdraw the choice
   * - Z
     - Zoom every photo to 100%, or back to fitted
   * - Shift + arrows
     - Move all zoomed photos together
   * - Ctrl+Z, Ctrl+Shift+Z (Cmd on a Mac)
     - Undo, redo (shared with the timeline)
   * - V, C, Shift + C
     - Preview, Compare, Classic
   * - Esc
     - Leave zoom; back to the timeline
