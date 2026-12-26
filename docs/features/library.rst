Library
=======

The **Library** tab shows every imported photo as a timeline, newest
first, grouped by the day it was taken. Each day starts with a header
showing the date, the places photos were taken that day, and how many
photos it has. A night that goes on past midnight stays on the day it began
(:ref:`features-calendar-days`). Photos without a capture date come last,
under *No date*.

.. _features-library-views:

Four views
----------

The switch at the start of the bar chooses how to look at the photos. The
view is remembered the next time the app starts.

.. list-table::
   :header-rows: 1

   * - View
     - Shows
     - Key
   * - **Photos**
     - Every photo in one even grid, in the order they were taken. This is
       the view the app starts with.
     - Ctrl+1
   * - **Series**
     - Every series on a card of its own (:ref:`features-library-cards`),
       with **Merge** and **Split** (:ref:`features-library-regroup`).
     - Ctrl+2
   * - **Calendar**
     - The days with photos; click one to open it (:doc:`/features/calendar`).
     - Ctrl+3
   * - **Projects**
     - Photos of one shoot, event or trip together, whatever their series
       (:doc:`/features/projects`).
     - Ctrl+4

On macOS the keys are ⌘1 to ⌘4. Without Ctrl or ⌘, the digits are star
ratings.

The filters and the search apply in every view. Changing between **Photos**
and **Series** keeps the current photo and the selection, and scrolls to it.
An opened day or project is a timeline like the others, with a bar above it:
**Series in sections** shows its series on cards or puts all photos in one
grid. **Esc**, with nothing selected, goes back to the calendar or to all
projects.

The timeline stays fast with tens of thousands of photos: its full height
is known from the number of photos per day, only the rows on screen (and
a margin around them) are drawn, and photo details are loaded page by
page as you scroll. While importing, new photos appear as each one is
copied.

Tiles
-----

Each tile shows the whole photo
(never cropped), with:

- **RAW** when the photo has a RAW file. For a RAW+JPEG pair the tile
  shows the camera's JPEG, or the RAW if
  :ref:`pair_view <reference-settings-pair-view>` says so. A RAW that
  cannot be rendered falls back to its JPEG.
- a green flag for picks and a red cross for rejects (rejected
  photos are dimmed and greyed),
- its star rating,
- a gold border and a **★ Best** label on the best photo of a series
  (:ref:`features-series`).

Hover a tile for its file name, capture time, camera and place.

.. _features-library-cards:

Series cards
------------

In the **Series** view, and in an opened day or project with **Series in
sections** on, every series with two or more photos in view starts on its own
line and has a card around all of its photos, with clear space before the next one.
Photos in no series flow on together between the cards. The header of a card
shows:

- how many photos the series has, for example *Series · 9 photos*, or
  *Series · 4 of 9 photos* when a filter hides some of them, and when it
  starts;
- its **likeliness**: how surely the photos belong together, as a bar, a
  percentage and a word. *Very likely* is 80% or more, *Likely* 60% or more,
  and *Unsure* less (:ref:`features-series-likeliness`);
- **Grouped by you** when you merged or split it;
- **Compare** (:doc:`/features/compare`), **Split**, and **…** for
  everything else.

Click the header to select all photos of the series. Ctrl+click (⌘+click on
macOS) adds or removes the series, and Shift+click selects up to it.

Series are always in the order they were taken, newest or oldest first. For
search results, the photos follow each other and those of a series are framed.

.. _features-library-regroup:

Merging and splitting series
----------------------------

Wherever series are on cards, the bar has two buttons for this:

- **Merge** (or **M**) makes one series of everything selected: whole
  series, not only their selected photos, and single photos. Select photos
  of two or more series first, for example with Ctrl+click on their headers.
- **Split** (or **S**) cuts the series right before the current photo, the
  one you clicked last: that photo starts the new series. While you point at
  the button, a line in front of the photo shows where the cut will fall.
  The **Split** button in the header of a card does the same for that series.

A button that cannot be used says what to select first. There is nothing to
split before the first photo of a series, and a stacked series has to be shown
in full before it can be split.

To join two series that follow each other, click **Merge** in the gap
between their cards. It joins exactly those two, whatever is selected.

The current photo stays the current one, so the next cut can follow right
away. **J** is the opposite of **S**: it joins the series that starts with
the current photo to the photo taken right before it. **S** and **J** also
work on the photo in the loupe, and in the **Photos** view.

**Right-click** a photo or the header of a series for these and more:
compare, preview, add to a project, split before this photo, merge with the
previous or next series, make this the best photo, and back to automatic
grouping. The arrow keys, Enter and Esc work in the menu.

A message then says what happened and which photo is the best of each new
series, with an **Undo** button. Undo and redo also cover merging and
splitting, in order with your picks, rejects and ratings. How the grouping
itself works is described in :ref:`features-series-correcting`.

.. _features-library-stacks:

Stacked series
--------------

**Stack series** above the timeline shows only the best photo of each
series, with the number of photos in the stack on its tile. Click that
number to show all photos of the series, and again to put them away; on a
card, **Stack** in its header does that too. Stacking works the same in every
view.

Nothing else takes a stack apart. In the loupe, **←** and **→** go from stack
to stack, also after looking at the photos of one in a compare view or in the
ribbon. When another photo becomes the best of its series, it is on top of the
stack from then on, and the stack stays in its place.

Selecting photos
----------------

.. list-table::
   :header-rows: 1

   * - Action
     - Selection
   * - Click
     - Only that photo.
   * - Click the header of a series
     - All photos of that series.
   * - Shift+click
     - Every photo from the last clicked one to this one, across days.
   * - Ctrl+click (⌘+click on macOS)
     - Adds or removes that photo; Shift+Ctrl/⌘+click adds a range.
   * - The round checkbox on a tile (shown on hover, and on every tile
       while several are selected)
     - Adds or removes that photo, without a modifier key. Selected
       photos have a blue tick and a blue border; green is for picks.
   * - Ctrl+A (⌘+A on macOS)
     - Every photo in view: all that match the filters, also those further
       down that are not loaded yet.
   * - Esc
     - Clears the selection.

With two or more photos selected, **Compare** (or **C**) shows them side
by side (:doc:`/features/compare`). **Add to project…** puts the selected
photos into a project (:ref:`features-projects-add`); the header of a series
and stacks stand for all photos of their series.

The number of selected photos is shown above the timeline.

Next to the photo count, **12 of 40 series left** shows how far culling
has come: a series is left while one of its photos in view is neither
picked nor rejected (auto-picked photos still count as undecided). It
follows the filters, and reads **All 40 series decided** when nothing is
left.

.. _features-library-loupe:

Loupe
-----

Double-click a photo, or press **Space** or **Enter** on the selected one,
to view it full screen. With nothing selected, Space opens the first photo
on screen. The photo is fitted to the window; zoom to 100% to check focus.

**Home**, at the top left, leads back to the timeline, and so do Space and
Esc.

.. list-table::
   :header-rows: 1

   * - Key
     - Action
   * - ← / →
     - Previous / next photo
   * - Z, or click the photo
     - Toggle 100% zoom. Clicking zooms in on the spot you clicked; drag to
       move around, click again to fit.
   * - I
     - Show or hide the information panel
   * - R
     - Switch between the RAW and the JPEG of a RAW+JPEG pair
   * - P, X, U, 0 – 5
     - Pick, reject, unflag, rate (:ref:`features-library-culling`)
   * - Shift+P, Shift+X, Shift+U
     - Decide, then show the next photo
   * - V
     - Show the best photo of the series beside this one
   * - Space
     - Close the loupe
   * - Esc
     - Leave 100% zoom, then close the loupe

The bar at the top of the loupe shows the photo's decision and does the
same with the mouse: **Pick**, **Reject**, **Unflag** and the stars
(click the current rating again to clear it). With **Auto-advance** ticked,
every decision (button or key) moves on to the next photo, so you can go
through a shoot with P and X alone; the choice is remembered. The order
is series by series: inside a series you get its undecided photos best
first, and only when all of them are decided does the loupe move on to
the next series (again at its best undecided photo). Plain arrow keys
still move strictly through the timeline.

The information panel shows when and where the photo was taken (with the
UTC offset when known), camera, lens, exposure (aperture, shutter speed,
ISO, focal length), size, GPS position and the photo's files with their
sizes. Closing the loupe leaves the last viewed photo selected in the
timeline.

For a photo in a :doc:`series </features/series>`, a **ribbon** along the
bottom shows every photo of the series in capture order, with the shown one
outlined, the best marked *Best*, picks flagged and rejects dimmed, and
"3 of 7" saying where you are. Click a frame to open that photo, also one
inside a stack: the series stays stacked, and the arrow keys go on to the next
stack. Frames of photos hidden by a filter are greyed out and cannot be opened
from here.
**Compare with best** (or **V**) shows the series' best
photo beside the shown one, so the two can be judged at once; when the shown
photo is the best, the runner-up is shown, labelled *Runner-up*. The switch
is kept while the app is open and is off at first. The second photo uses the
same RAW/JPEG choice and is hidden while the shown photo is at 100%.

The switch beside **Home** leads to the compare views on the shown photo, as
do **C** and **Shift+C**; **V** comes back from there
(:ref:`features-compare-views`).

The fitted view uses a 2048-pixel preview. 100% zoom uses a full-size
image, created the first time you zoom into a photo and then cached
(:doc:`/reference/data-locations`).

.. _features-library-raw-jpeg:

RAW+JPEG pairs
~~~~~~~~~~~~~~

For a RAW+JPEG pair, the bar at the bottom has a **JPEG · RAW** switch
(or press **R**). It starts on the file
:ref:`pair_view <reference-settings-pair-view>` chooses (the JPEG by
default), and your choice stays while you move through photos until the
loupe is closed. While zoomed to 100%, the same spot stays in view. A photo
with one file shows which one it is (**RAW**, **JPEG**, **HEIC** …). The RAW
is shown through the preview the camera stores inside it, so it often
looks much like the JPEG. If a file cannot be rendered, the loupe says so
and offers the other one.

.. _features-library-culling:

Culling
-------

Mark photos as **picks** or **rejects** and give them **star ratings**
with the keyboard (:doc:`/reference/keyboard-shortcuts`): P, X and U for
pick, reject and unflag, 1–5 for stars and 0 to clear. In the timeline the
keys apply to every selected photo; in the loupe, to the photo shown.
Picked photos have a green ring in the timeline. Hold
**Shift** (Shift+P, Shift+X, Shift+U) to move on to the next photo
afterwards, in the loupe or with one photo selected in the timeline.
In the loupe and in compare, **↑** picks and **↓** rejects too (with
**Shift** to move on), so a whole cull fits on the arrow keys.

**Picks** counts only photos you marked. The app's suggestions are
separate: see :ref:`features-library-auto-pick`.

.. _features-library-auto-pick:

Auto-pick
~~~~~~~~~

Once photos are analyzed, the app marks the ones it thinks are keepers as
**Auto-picked** (an *Auto* badge with a flag and a thin light-green ring
on the tile, *Auto-picked* in the loupe; picks get a thicker, solid green
ring). A photo is auto-picked when all of these hold:

- it is the best photo of its series (:ref:`features-series`), or in no
  series;
- its combined quality score (:ref:`features-series-score`) is at least
  50% (:ref:`reference-settings-auto-pick`);
- nobody important has closed eyes (:ref:`features-ai-faces`).

A best photo you chose yourself (**B**) is always auto-picked. When you
reject the best photo of a series, the next best one takes its place.

Auto-pick is only a suggestion and never overrides you: picking or
rejecting a photo replaces it, and **U** (unflag) brings it back. It is
not written to XMP sidecars and not exported as a pick. To keep the
suggestions, click **Pick all N auto-picked** under **Flag** in the
filters: every auto-picked photo becomes a pick, in one step that
**Undo** reverses. Filter by **Auto-picked** to go through them first.

.. _features-library-suggested-rejects:

Suggested rejects
~~~~~~~~~~~~~~~~~

In each series leaf of two or more photos, the app compares every other
photo with the leaf's best photo and may suggest rejecting it. A photo
shows **Reject?** (an x-mark badge on the tile, with the reason in its
tooltip; *Reject? <reason>* next to *Auto-picked* in the loupe) for one of
two reasons:

- **Much blurrier than the best**: its relative sharpness is 0.5 or less,
  that is a quarter of the detail or less;
- **Nearly the same as the best**: it is a near-duplicate of the best
  photo and its rank score is at least 0.05 lower. If you chose the best
  photo yourself (**B**), no score margin is needed.

Photos that are already rejected, photos without analysis, and every photo
of a series whose best photo is rejected get no suggestion. When you
reject the best photo, the suggestions of its leaf disappear at once and
come back measured against the new best once the series is rebuilt.

A suggestion is never a decision. It shows only while the photo is
unflagged; picking or rejecting hides it. Nothing is moved or deleted.
Press **A** to reject all suggested rejects of the selected photo's
series in one step; the toolbar says how many it rejected, and **Ctrl+Z**
undoes it. Turn the suggestions off with
**Suggest rejects** in **Settings → Series**
(:ref:`reference-settings-auto-pick`).

Decisions are saved immediately. **Undo** and **Redo** (the two arrow
buttons at the right of the toolbar, or Ctrl+Z / Ctrl+Shift+Z) step back and forward through the
last 200 changes, including merged and split series; undoing restores each photo's previous flag and rating,
even when a change covered photos that had different ones.

Filters
-------

The **search box** above the timeline finds photos by describing them
(:ref:`features-ai-search`).

The **Filters** panel beside the timeline (toggle it with the
**Filters** button) narrows the timeline to matching photos:

.. list-table::
   :header-rows: 1

   * - Filter
     - Shows
   * - Flag
     - Picks, auto-picked, unflagged and/or rejects (any of the chosen
       ones; auto-picked photos are also unflagged)
   * - Suggested rejects
     - Photos the app suggests rejecting
       (:ref:`features-library-suggested-rejects`), by reason:
       **Near-duplicates** and/or **Blurred**. Chosen together with flags,
       photos matching any of them are shown.
   * - Rating
     - Photos with at least the chosen number of stars
   * - Series
     - Photos **In a series** or **Single** ones; or whole series (time
       groups): those **Left to decide**, with a photo that is neither
       picked nor rejected (auto-picked photos are undecided), or the
       **Decided** ones
   * - Best of each series only
     - Hides photos that are in a series but are not its best photo
       (:ref:`features-series`); photos in no series stay.
   * - Project
     - The photos of one project, or those **In no project**. Suggested
       projects count too, until you dismiss them (:doc:`projects`). The
       filter is there once there is a project. In an opened project it
       shows the photos that are in both.
   * - Camera
     - Photos taken with that camera: one button per camera, with its
       photo count, the most used first (the six most used, then **All N
       cameras**). Click the chosen camera again, or **Any**, to show
       every camera. Files that spell one camera differently (*Canon* /
       *EOS R5* and *Canon* / *Canon EOS R5*) are one camera.
   * - Lens
     - Photos taken with that lens
   * - Shooting settings
     - A range of ISO, shutter speed, aperture and/or focal length. Leave
       one end on **Any** for *ISO 3200 or higher* or *1/250 s or faster*.
       Both ends are included, also when the camera rounds in its own way
       (1/64 s counts as 1/60 s). The focal length is the lens's own, not
       its 35 mm equivalent. Photos that do not say a setting are hidden
       while it is filtered.
   * - Date
     - Photos taken from / until a day (both included)
   * - Place
     - A country, or one city in it
   * - Quality
     - Photos whose sharpness, exposure and/or low-noise score is at least
       25, 50 or 75% (:doc:`/reference/quality-scores`). Photos not analyzed
       yet are hidden while a quality filter is on.
   * - Aesthetic, Critique score, Hide closed eyes, People
     - AI signals, once the models have run (:ref:`features-ai-library`)

**People in view** (in the Quality section, under People) shows a face for each person in the
photos currently shown, with a photo count. Click one to show only that
person's photos; the chip shows the person's name, or **Person N** without
one. The loupe info panel has a **People** row with a link for each person
in the photo (*Ana · K photos*) that applies the same filter.

**Naming people.** With a person chosen, type a name in the field under the
faces and press Enter (Escape cancels; an empty name clears it). In the
loupe, the pencil next to a person renames them the same way.

**Merging people.** When one person was split into two, choose one of them,
click **Same person as…**, pick the other faces of that person and click
**Merge**. If more than one of them has a name, you are asked again, since
only the chosen person's name stays shown. **Undo** in the message after the
merge separates them again. Names and merges stay when the library is
grouped again, for example after a new face model
(:doc:`/architecture/decisions/0022-naming-and-merging-people`).

Filters combine: *Picks* with *3★+* in *Lisbon* shows picked photos of
three stars or more taken in Lisbon. Every option shows how many photos
in the library have it. Active filters appear as chips above the
timeline; remove one with its cross, or all with **Clear all**. Filters are
kept while the app is open.

The timeline, day headers and counts all reflect the filters. A decision
updates the view right away when the filters are about decisions (Flag,
Suggested rejects, Rating, and series left to decide or decided): a photo you
reject leaves a *Picks* view, and a series leaves *Left to decide* with its
last undecided photo.

Sorting
-------

The menu above the timeline orders it. The **Series** view offers only the
first two; another order chosen in **Photos** is there again when you go back.

- **Newest first** (default) and **Oldest first** group photos by day.
- **Recently imported** lists the latest imports first.
- **Best quality first** orders by the combined score
  (:ref:`features-series-score`: technical, aesthetic and faces) and shows
  each photo's score on its tile; photos not analyzed yet come last.

The chosen order is remembered across folders and runs of the app (filters
are kept only for the run).

The last two show one list without day headers. Sorting works with every
filter and with **Stack series**, and is kept while the app is open.

.. _features-library-analysis:

Background analysis
-------------------

After an import, Picturesque analyzes every photo in the background to
score its sharpness, exposure and noise
(:doc:`/reference/quality-scores`) and to hash its visual layout for
finding similar photos (:doc:`/reference/similarity`), which groups photos
into :doc:`series </features/series>`. The loupe shows the scores under
**Quality**. While it works, the progress ring at the top right shows
**Analyzing 120 / 300** (:ref:`features-library-progress`). Photos on screen are analyzed first, so scrolling
to a day gets its results within seconds. Analysis continues where it left
off after the app restarts. With the CLIP model downloaded, analysis also
computes image embeddings (:ref:`features-ai-embeddings`).

AI analysis (aesthetic scores and similar photos, faces and closed eyes)
needs its models, which are not bundled with the app
(:ref:`features-ai-models`). Until they are downloaded, photos get only
the other analyses, and the toolbar shows **AI analysis needs models**, or
which analysis needs one when only one is missing:
click it to open Settings, where **AI models** downloads them. Photos are
then analyzed with the new models automatically. The toolbar does not ask for
models that nothing uses with your settings: the pose model matters only to
series by a fixed pause, with **Find people and poses** on.

.. _features-library-progress:

Progress ring
~~~~~~~~~~~~~

The ring at the top right of the window shows background work on every
tab, one thing at a time:

.. list-table::
   :header-rows: 1

   * - Shows
     - Meaning
   * - **Importing · 12 left**
     - Photos are being read and copied into the library; the ring spins.
   * - **Looking for photos**
     - An import folder is being scanned.
   * - **Analyzing 120 / 300**
     - Photos are being analyzed; the ring fills as they finish.
   * - **Import paused**, **Analysis paused**
     - Work waits, for example for disk space (amber).
   * - **Up to date**
     - Nothing is waiting.

Photos that could not be imported are counted in red next to it. Click
the ring for details (what is being copied, why work is paused) and
**Open Activity**.

.. _features-library-reanalyze:

Analyzing photos again
~~~~~~~~~~~~~~~~~~~~~~

Each photo is analyzed once. To analyze photos again, for example after
an analysis failed or after downloading a new model:

- select photos in the timeline and click **Re-analyze** above it, or
- click **Re-analyze all photos** in **Settings → Analysis** (and confirm).

The photos go back into the queue, the selected ones first, and the
progress ring shows **Analyzing …** again. Until a photo's new results are
ready, its earlier ones stay in use, so scores, series, auto-picks and
quality filters keep working meanwhile; when the new results are stored,
series and auto-picks are updated. Your decisions (picks, rejects,
ratings, a best photo you chose) are never changed. If AI models are not
downloaded yet, **Re-analyze all photos** says which analyses need them.

.. _features-library-sidecars:

XMP sidecars
------------

Picks, rejects and ratings are written to **XMP sidecar files** next to
each photo in the library, so other photo tools see them
(:doc:`ADR-0009 </architecture/decisions/0009-xmp-sidecars-for-culling-decisions>`).
Photo files themselves are never modified.

.. list-table::
   :header-rows: 1

   * - Written
     - Value
     - Read by
   * - ``xmp:Rating``
     - Stars 0–5, or −1 for a rejected photo
     - darktable, Lightroom, Bridge
   * - ``digiKam:PickLabel``
     - 3 for picks, 1 for rejects, 0 otherwise
     - digiKam
   * - ``picturesque:Flag``, ``picturesque:Stars``
     - The exact flag and stars (a rejected photo keeps its stars)
     - Picturesque
   * - ``darktable:colorlabels``
     - The colour label for picks, and for auto-picks once a folder is
       finished (:ref:`reference-settings-labels`)
     - darktable
   * - ``xmp:Label``, ``digiKam:ColorLabel``
     - The same colour label
     - Lightroom, Bridge, digiKam
   * - ``picturesque:Label``
     - Which label Picturesque set, so it only ever changes its own
     - Picturesque

darktable has no pick flag, so picks show there as a **colour label**:
green by default. A label you set in another tool is kept: darktable keeps
both, and Lightroom and digiKam (which allow one label) get ours while the
photo is a pick and keep theirs otherwise.

- If a photo already has a sidecar (for example from darktable or
  Lightroom), it is **updated in place**: only the properties above are
  changed; everything else other tools stored there is kept.
- Otherwise a new sidecar is created next to the photo's RAW file (or its
  only file), named ``IMG_0042.CR3.xmp`` by default (darktable,
  digiKam) or ``IMG_0042.xmp`` (Lightroom, Bridge); see
  :ref:`reference-settings-sidecar-naming`.
- Sidecars are written in the background about a second after you stop
  changing decisions, so rapid culling writes each file once, and again
  when the app closes. Anything that could not be written is retried after
  the next change and when the app starts.
- Sidecars live next to the photos **in the library**, not in the folders
  you imported from. The toolbar says **Saved to XMP ✓** once every
  decision is written (*Saving to XMP…* meanwhile, or how many could not
  be written and why); in the desktop app, clicking it opens the library
  folder. In the photo view, **Show in folder** next to each file opens
  its folder with the file selected.
- A sidecar that cannot be read as XMP is left untouched.

On import, decisions found in existing sidecars (ratings, darktable or
Lightroom rejects, digiKam pick labels) become the photo's starting
decision.

Checking with other tools
~~~~~~~~~~~~~~~~~~~~~~~~~

To confirm that another tool picks up decisions:

1. In Picturesque, rate a RAW photo 3 stars and pick another; reject a
   third.
2. **darktable**: import the library folder (or re-read sidecars with
   *selected images → metadata → refresh EXIF*). The first photo shows
   three stars and the rejected one shows the reject mark.
3. **digiKam**: with *Settings → Metadata → Sidecars → Read from sidecar
   files* enabled, the picked photo shows the green "Accepted" pick label
   and the rejected one the red "Rejected" label.
4. **Lightroom Classic**: set sidecar naming to ``IMG_0042.xmp``, then
   *Metadata → Read Metadata from Files*; ratings appear. Lightroom does
   not read pick/reject flags from XMP.
