.. _features-series:

Series
======

A **series** is a run of photos taken close together that show the same
scene: a burst, or several attempts at the same shot. Picturesque finds
series automatically, so you can compare their photos and keep the best.

How series are found
--------------------

Picturesque looks at every two consecutive photos and asks whether they
belong together (:doc:`ADR-0023 </architecture/decisions/0023-smart-series>`):

- **Rhythm.** A pause counts as long or short against the pauses around it.
  After a burst at ten photos a second, two seconds are a break; in slow
  work, twenty seconds may not be.
- **Content.** Photos that look alike stay together, others part. They are
  compared by perceptual hash (:doc:`/reference/similarity`) and, once the
  CLIP model has analyzed them, by image embedding
  (:ref:`features-ai-embeddings`), relative to how alike the photos of that
  part of the shoot are anyway. A single odd frame (someone walking through
  the shot) stays when the next photo looks like the series again.

A pause of more than **10 minutes**, or a move of more than **200 m** when
both photos have GPS, always starts a new series. A series has at least two
photos; photos without a capture date join one only by hand.

Until a photo has been analyzed, it is grouped by rhythm alone. Series are
updated in the background as analysis progresses and after each import
(:ref:`features-library-analysis`).

.. _features-series-likeliness:

Likeliness
----------

Each series has a **likeliness**: how surely its photos belong together. It
is high for a burst of one scene and lower when a pause or a change of
content inside the series was a close call, so a low value shows where to
look first. One weak place lowers it, even in a long series. Series you
merged or split yourself are judged the same way: the value says what the
photos look like, not whether you were right.

.. _features-series-hierarchy:

Groups, subjects and poses
--------------------------

This section describes the other way of grouping, **Fixed pause**
(**Settings → Series → Group photos by**). Smart series are not split
further: each is one frame with one best photo.

Design: :doc:`ADR-0019 </architecture/decisions/0019-hierarchical-series>`.
A series is a tree: **time group**, then **subject** (Person, Animal or
Other), then **pose** (Person and Animal only), then **view angle**, then
**camera settings**. The best photo is ranked per leaf of the tree, and a
photo you chose wins within its leaf.

- **Time group.** Photos in capture order stay together until a gap longer
  than **10 minutes** or a GPS jump of more than **200 m** (only when both
  photos have GPS). A group has at least two photos; undated photos are
  never grouped. The old 30-second limit is kept in saved settings but
  ignored.
- **One series per subject and person.** A time group is split into
  series: its people, animals and scenery never share a series, and neither
  do two different people. A person is told by their face
  (:ref:`features-ai-faces`): photos whose main faces look alike belong
  together, and a photo without a usable face (turned away, or a face under
  40 px) stays with the photo before it. Without the face models, all
  people of a time group stay in one series.
- **Subject.** Person when a person or a face of at least 40 px is found;
  Animal when CLIP favors animal prompts (:ref:`features-ai-pose`);
  otherwise Other. Photos not analyzed yet are Other. No manual override
  yet.
- **Pose.** People are compared by joint angles (:ref:`features-ai-pose`);
  poses are numbered Pose 1, 2, ... in order of appearance in each branch.
  Animals are clustered by CLIP similarity (0.92) for now, without
  keypoints.
- **View angle.** People by head or body yaw, split at gaps over 30
  degrees; other photos by CLIP similarity (0.87) or perceptual hash.
- **Camera settings.** Focal length (mm), f-number and shutter speed to
  1/3 stop, shown like ``45mm f/4 1/250``; ISO is ignored.

In the grid a series is one frame; the first photo of each leaf carries a
label naming its branch and pose ("People · Pose 1", "Scene"), and every
photo shows its view angle (when the pose has several) and camera-settings
tag. The loupe's information panel repeats it under *In series*.
**Shift+S** and **Shift+J** split or join at the pose level (ignored
on Other photos); the same key again removes that correction. **S** and
**J** split and join the series itself (:ref:`features-series-correcting`).
View and camera-settings levels take no corrections. Settings:
:ref:`reference-settings-series`.

Adjusting the thresholds
------------------------

In **Settings → Series**, choose how photos are grouped:

- **Smart (rhythm and content)**, the default. A slider goes from *Fewer,
  larger series* to *More, smaller series*.
- **Fixed pause.** Set the longest pause, the distance that starts a new
  series, the pose and view-angle tolerances and the similarity limit. The
  pause and the distance also limit smart series.

Series are regrouped as soon as you save
(:ref:`reference-settings-series`).

The best photo
--------------

Each series has a **best photo**, ranked from the technical scores
(:doc:`/reference/quality-scores`) and, once the AI models have run, the
aesthetic score and faces (:doc:`/features/ai`):

.. code-block:: text

   score = (wₛ · sharpness + wₑ · exposure + wₙ · low noise + wₐ · aesthetic)
           / (wₛ + wₑ + wₙ + wₐ)
   score × 0.5 when someone important has closed eyes,
         down to × 0.25 as more of them blink

- **Sharpness** is relative to the sharpest photo of the series: 1 for the
  sharpest, 0.25 less for each halving of detail. In a burst every frame
  may be "sharp"; the crispest one still wins. With faces, the face's
  sharpness relative to the sharpest face of the series counts as much as
  the whole photo's, so the frame where the face is in focus wins.
- The **aesthetic** term counts only for photos the CLIP model has
  analyzed (:ref:`features-ai-aesthetic`).
- **Closed eyes** of the largest face, or of any face at least half its
  size, halve the score: a sharp blink loses to a slightly softer frame
  with open eyes (:ref:`features-ai-faces`).
- In a **group shot**, each further important face with closed eyes lowers
  the score more: with *n* faces whose eyes could be judged and *k*
  blinking, the factor is 0.5 × (1 − 0.5 × (k − 1) / n). When every frame
  of a group has someone blinking, the one with the fewest blinks wins.
- The weights default to 0.6 (sharpness), 0.3 (exposure), 0.1 (noise) and
  0.4 (aesthetic) and can be changed in **Settings → Series**
  (:ref:`reference-settings-ranking`). Only their ratios matter; an
  aesthetic weight of 0 ranks by technical scores alone.
- **Rejected** photos rank last, and photos not analyzed yet just before
  them.
- Ties go to the earlier photo, so the ranking never changes by itself.

Whether this matches your own choices can be measured on a shoot of yours
with :repo:`spikes/ranking/README.md`.

You can **choose the best photo** yourself. Your choice wins over the
ranking and is kept when photos are re-analyzed; if a series contains
several photos you chose (after joining series), the latest choice wins.
Withdrawing a choice returns the series to the ranking. The best photo is
recomputed when scores arrive, when you reject a photo and when the
weights change.

.. _features-series-score:

Combined score
--------------

Every photo also gets a combined **score** (0–1) for comparing photos
across the library: the technical overall score, scaled by the face's
sharpness when there are faces, averaged with the aesthetic score when
there is one, and lowered for closed eyes as above. The loupe shows it as
**Score**, and **Best quality first** sorts by it.

.. _features-series-correcting:

Correcting series
-----------------

When the automatic grouping is wrong, change it yourself:

- **Merge** series, single photos or both into one series. They need not be
  next to each other in time, and undated photos can be included.
- **Split** a series in two, before the photo that should start the new one.
- **Back to automatic grouping** returns the photos of a series you made to
  the automatic grouping.

A series made by hand stays as it is when photos are analyzed again, others
are imported or the settings change, in both ways of grouping. Photos before
and after it are never joined across it, and the other series keep their
boundaries. Its best photo is chosen like that of any series, and a best
photo you chose before still wins. Each change can be undone exactly.

In the Library, **Merge** and **Split** in the bar do this for the selection
and the current photo, as do **M** and **S**; **J** joins the series that
starts with the current photo to the photo taken before it
(:ref:`features-library-regroup`).

Earlier versions saved a softer correction for a single photo with **S** and
**J**. Those corrections still count whenever series are recomputed; a series
you merge or split now takes their place for its photos.

Series in the grid
------------------

In the **Series** view of the Library (:ref:`features-library-views`), and in
an opened day or project:

- Series come in time order, by their start; inside a smart series, or one
  made by hand, the photos are in capture order. With a fixed pause they
  are ordered by the hierarchy: people, then animals, then everything else;
  within a subject by pose, view angle and camera settings, then by capture
  time. A series is therefore never split by the photos of another series,
  and a pose's photos sit together. A series that goes on past midnight stays
  whole, on the day it began (:ref:`features-calendar-days`).
- Each series has a **card** of its own, on its own line, with its size, its
  likeliness and what you can do with it (:ref:`features-library-cards`).
  With a fixed pause, every sub-series inside it (a pose, a view, a set of
  camera settings) has a colored frame. People and animals take the color
  from the pose number, so the same pose keeps its color across views and
  settings; the label's left edge repeats it. When a sub-series continues on
  the next row, the frame's edge there is dashed and open.
- The best photo has a **gold border** and a **★ Best** label. Rejected
  photos stay dimmed.
- The loupe shows a ribbon of the whole series and can show the best photo
  beside the current one (**V**, :ref:`features-library-loupe`).
- Press **C** to compare the best photo with the others of its series, one
  after the other (:ref:`features-compare`).
- Press **B** to make the selected photo (or the photo in the loupe) the
  best of its series; press it again on that photo to withdraw the choice
  (:doc:`/reference/keyboard-shortcuts`).
- Photos much blurrier than the best, or nearly the same as it, can show
  a **Reject?** badge; press **A** to reject them all
  (:ref:`features-library-suggested-rejects`).
- The **Photos** view shows the same photos in one grid, each at the time it
  was taken, without cards.
- **Stack series** (above the timeline) shows each series as its best
  photo, with a stack button giving the series' size. Click it to show
  all photos of that series; click the stack button (now without a
  number) on its best photo to stack it again. Stacking works with filters:
  a stacked series shows its best-placed photo among those matching the
  filters, and the button says how many match, for example *3 of 17*. Whether
  series are stacked is kept for the session.

The grid updates by itself whenever series or their best photos change:
during analysis (at least every five seconds while photos are being
analyzed), after imports, culling and corrections.
