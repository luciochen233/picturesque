Settings
========

Settings are stored in the catalog database and apply immediately; no
restart is needed. Invalid values are rejected with a message explaining
what to change, and nothing is saved when any value in a change is
invalid.

Language
--------

The interface is available in English and Simplified Chinese (简体中文). It
follows the system language and can be chosen in Settings, under
**Language**, which applies at once. The choice is stored on this computer
only, not in the settings file; the settings know the language in use
(``language``, a BCP 47 code such as ``en`` or ``zh-Hans``), because
critiques and the tray are written in it. Critiques may have a language of
their own, see :ref:`reference-settings-critic`.

.. _reference-settings-library-root:

``library_root``
----------------

The root folder of the Clean library, where imported photos are copied.

:Type: absolute path, or unset
:Default: unset (chosen on first import)
:Validation: must be an absolute path to an existing folder that
   Picturesque can create files in. Once the library has photos, the
   folder cannot be changed (photo locations are stored relative to it);
   moving a library is not supported yet. Writability is checked by creating and
   removing a temporary file, so read-only mounts and folders without
   permission are caught.

.. _reference-settings-path-template:

``path_template``
-----------------

How photos are arranged inside the library. Tokens in braces are replaced
with values from each photo.

:Type: text
:Default: ``{year|Undated}/{date}/{name}.{ext}``, for example
   ``2026/2026-10-12/IMG_0042.CR3``
:Validation: must be a valid template; see :doc:`path-templates` for the
   tokens and rules. An invalid template is rejected with a message naming
   the problem.

.. _reference-settings-pair-view:

``pair_view``
-------------

Which file of a RAW+JPEG pair the grid, loupe and compare show
(:ref:`features-library-raw-jpeg`). In the Settings tab: **RAW+JPEG pairs**.

:Type: ``image`` or ``raw``
:Default: ``image``
:Values: ``image`` shows the camera's JPEG (or other rendered image, such as
   HEIC); ``raw`` shows the RAW through its embedded preview. Photos with
   only one of the two show that one either way. The loupe can switch to the
   other file at any time (**R**). Analysis always uses the JPEG of a pair,
   so scores do not change with this setting. Applies right away; grid
   images of the newly chosen files are made as they come into view.

.. _reference-settings-sidecar-naming:

``sidecar_naming``
------------------

How new XMP sidecars are named (:ref:`features-library-sidecars`).
Existing sidecars are always updated where they are.

:Type: ``file_extension`` or ``base_name``
:Default: ``file_extension``
:Values: ``file_extension`` writes ``IMG_0042.CR3.xmp`` (darktable,
   digiKam); ``base_name`` writes ``IMG_0042.xmp`` (Lightroom, Bridge).

.. _reference-settings-series:

``series``
----------

When photos form a series (:doc:`/features/series`).

:Type: object with ``grouping``, ``tightness``, ``group_gap_seconds``,
   ``gps_jump_m``, ``max_distance``, ``pose_max_deg``,
   ``view_max_yaw_deg`` and the unused ``max_gap_seconds``
:Default: ``{ "grouping": "smart", "tightness": 50, "max_gap_seconds": 30,
   "max_distance": 16, "group_gap_seconds": 600, "gps_jump_m": 200,
   "pose_max_deg": 25, "view_max_yaw_deg": 30 }``
:Values for both ways of grouping: ``grouping``: ``smart`` (from the
   shooting rhythm and what the photos show) or ``pause`` (a new series
   after a fixed pause, then split by subject, pose, view and camera
   settings). ``group_gap_seconds``: a pause longer than this always starts
   a new series, 1–86400. ``gps_jump_m``: the distance in metres between
   two photos with GPS that starts a new series, 10–100000.
:Only for ``smart``: ``tightness``: how readily a new series starts, 0
   (fewer, larger series) to 100 (more, smaller series).
:Only for ``pause``: ``max_distance``: the most perceptual-hash bits two
   photos of one view angle may differ, 0–32; lower is stricter
   (:doc:`similarity`). ``pose_max_deg``: the largest mean joint-angle
   difference, in degrees, for two people to share a pose, 1–90.
   ``view_max_yaw_deg``: the largest head-turn gap, in degrees, inside one
   view angle, 1–90.

``max_gap_seconds`` stays in saved settings but is ignored. Settings saved
before ``grouping`` existed use ``smart``.

Changing it regroups series immediately; series merged or split by hand
stay. See :ref:`features-series`,
:doc:`ADR-0019 </architecture/decisions/0019-hierarchical-series>` and
:doc:`ADR-0023 </architecture/decisions/0023-smart-series>`.

.. _reference-settings-ranking:

``ranking``
-----------

How much each score counts when choosing the best photo of a series
(:doc:`/features/series`).

:Type: object with ``sharpness``, ``exposure``, ``noise`` and ``aesthetic``
:Default: ``{ "sharpness": 0.6, "exposure": 0.3, "noise": 0.1, "aesthetic": 0.4 }``
:Values: numbers, zero or more, at least one of the technical weights above
   zero. Only the ratios matter: ``{1, 0, 0, 0}`` ranks by sharpness alone.
   ``aesthetic`` counts only once the CLIP model has analyzed the photos.

Changing it re-ranks series immediately.

.. _reference-settings-ai:

``ai``
------

Where local AI models run (:doc:`/features/ai`).

:Type: object with ``provider`` and ``pose``
:Default: ``{ "provider": "auto", "pose": true }``
:Values: ``auto``, ``cpu``, ``directml``, ``coreml`` or ``webgpu``. A
   provider the build lacks, or that fails to start, falls back to the CPU.
   ``pose`` turns pose analysis on or off
   (:ref:`features-ai-pose`).

.. _reference-settings-auto-pick:

``auto_pick``
-------------

Which photos the app marks as keepers
(:ref:`features-library-auto-pick`) and which it suggests rejecting
(:ref:`features-library-suggested-rejects`).

:Type: object with ``enabled``, ``min_quality`` and ``suggest_rejects``
:Default: ``{ "enabled": true, "min_quality": 0.5, "suggest_rejects": true }``
:Values: ``min_quality``: the combined quality score a photo needs,
   0–1 (shown as a percentage in Settings). ``suggest_rejects``: show the
   **Reject?** suggestion (**Suggest rejects** in Settings → Series).

Changing it updates the suggestions immediately. Changing
``suggest_rejects`` rebuilds the series and clears or recomputes the
suggested rejects.

.. _reference-settings-taste:

``taste``
---------

How much the user's own taste counts in the aesthetic score
(:ref:`features-ai-taste`). In the app: **Settings → Your taste**, as a
percentage.

:Type: object with ``personal_weight`` and ``shared``
:Default: ``{ "personal_weight": 0.5, "shared": true }``
:Values: ``personal_weight``: the share of the personal score, 0–1. 0 uses
   only the general aesthetic score, 1 only the personal one. Until enough
   picks and rejects exist, the general score is used whatever the value.
   ``shared``: learn from the decisions of every folder and the library
   (``true``) or only from the open one (``false``).

Changing it rescores photos immediately.

.. _reference-settings-critic:

``critic``
----------

Photo critiques from a local vision-language model
(:ref:`features-ai-critique`). In the app: **Settings → AI critic**.

:Type: object with ``enabled``, ``backend``, ``server``, ``model``,
   ``preset``, ``rubric``, ``background``, ``styles``, ``language``,
   ``translate_existing``, ``intensity``,
   ``score_weight`` and ``potential_weight``
:Default: ``{ "enabled": false, "backend": "builtin", "server":
   "http://127.0.0.1:11434/v1", "model": "qwen3-vl:4b", "preset":
   "professional", "rubric": null,
   "background": false, "styles": […], "language": null,
   "translate_existing": false, "intensity": "gentle",
   "score_weight": 0.25, "potential_weight": 0.15 }``, with
   ``professional`` as the only style that runs
:Values: ``backend``: ``builtin`` (the downloaded Qwen3-VL model, run by
   the app) or ``server``. ``server``: base address of an OpenAI-compatible
   API, ``http://`` or ``https://``. ``model``: a model the server has
   (``server`` only). ``preset``: the main style, whose ratings count in
   the aesthetic score: ``professional``, ``amateur`` or ``beginner``
   (:ref:`features-ai-critique-presets`); settings saved before styles
   existed load as ``professional``. ``rubric``: the custom rubric, what the
   model judges, at most 4,000 characters; ``null`` or empty uses the
   default rubric. It works with every style but ``backup``.
   ``background``: write critiques in the background, one at a time, in the
   styles that run. Needs ``enabled`` (:ref:`features-ai-critique-background`).
   ``styles``: what runs for which photos, see below.
   ``language``: what critiques are written in, a BCP 47 code; ``null`` is
   the language of the interface (:ref:`features-ai-critique-language`).
   ``translate_existing``: whether the background critic also translates
   critiques that are not in that language yet.
   ``intensity``: ``gentle`` (low priority and half the processor threads;
   waits during imports and analysis and on battery) or ``full`` (full
   speed). Changing it restarts the built-in helper. ``when_idle``, from
   earlier versions, reads as ``full``; see :ref:`reference-settings-idle`. ``score_weight``: the share of the critique score in the
   aesthetic score, 0–1, shown as a percentage in Settings
   (:ref:`features-ai-critique-score`). Critique scores count only while
   ``enabled`` is true. ``potential_weight``: for RAW originals, how far
   the critique rating moves toward the rating the critic says the photo
   could reach after editing, 0–1 (shown as a percentage, step 5, in
   Settings); 0 turns it off (:ref:`features-ai-critique-score`).

``styles`` has one entry for each of ``professional``, ``amateur``,
``beginner`` and ``backup``: whether the background critic runs it, and for
which photos (:ref:`features-ai-critique-rules`).

.. code-block:: json

   { "style": "backup", "run": true,
     "photos": { "any": [
       { "all": [{ "kind": "flag", "flag": "picked" }] },
       { "all": [{ "kind": "camera", "name": "iPhone" },
                 { "kind": "rating", "min": 4 }] } ] } }

A photo is taken when it meets all conditions of at least one group. An
empty ``any`` takes every photo. Entries left out do not run; settings saved
before ``styles`` existed run their ``preset`` for every photo. At most 20
groups of 20 conditions:

.. list-table::
   :header-rows: 1

   * - ``kind``
     - Fields
   * - ``flag``
     - ``flag``: ``picked``, ``auto_picked`` (suggested by the app) or
       ``unflagged`` (neither picked nor rejected)
   * - ``rating``
     - ``min``: at least this many stars, 1–5
   * - ``best``
     - None. The best photo of its series, or in no series
   * - ``format``
     - ``format``: ``raw``, ``jpeg``, ``heif``, ``png``, ``tiff`` or
       ``webp``
   * - ``camera``, ``lens``
     - ``name``: part of the name the app shows. Upper and lower case,
       spaces, ``-`` and ``_`` do not matter; a number must be whole
       (``Z 5`` is not in ``Z 50``)
   * - ``setting``
     - ``setting``: ``iso``, ``shutter`` (seconds), ``aperture`` (the
       f-number) or ``focal_length`` (mm); ``min`` and ``max``, both
       included, one of them optional
   * - ``faces``
     - ``min`` and ``max``, one of them optional. Photos the face models have
       not looked at yet do not match
   * - ``project``
     - ``id``

.. _reference-settings-idle:

``idle``
--------

Which background work waits until nobody uses the computer
(:ref:`features-background-idle`). In the app: **Settings → Background
work**.

:Type: object with ``minutes``, ``critic``, ``analysis`` and ``keep_awake``
:Default: ``{ "minutes": 15, "critic": true, "analysis": false,
   "keep_awake": true }``
:Values: ``minutes``: how long keyboard, mouse and trackpad must rest, 1 to
   240. ``critic``: the background critic waits. ``analysis``: the analysis
   of new photos waits. ``keep_awake``: keep the computer from sleeping
   while such work waits or runs and it is plugged in (macOS only).

.. _reference-settings-import:

``import``
----------

Watched import folders (:ref:`features-import-watching`).

:Type: object with ``rescan_minutes``
:Default: ``{ "rescan_minutes": 5 }``
:Values: ``rescan_minutes``: how often watched folders are scanned again,
   0–1440 minutes. ``0`` scans only when a folder reports a change and when
   the app starts.

.. _reference-settings-labels:

``labels``
----------

The colour labels written to XMP sidecars (:ref:`features-library-sidecars`),
so tools without a pick flag, like darktable, show picks.

:Type: object with ``pick`` and ``auto_pick``, each ``red``, ``yellow``,
   ``green``, ``blue``, ``purple`` or ``null`` (no label)
:Default: ``{ "pick": "green", "auto_pick": "yellow" }``
:Behaviour: ``pick`` is written for picks; ``auto_pick`` for auto-picked
   photos when a folder is finished. A change applies to sidecars written
   from then on.

.. _reference-settings-delete-after-copy:

``delete_after_copy``
---------------------

What **Clear folder…** may delete after keepers were copied out of a
folder culled in place (:ref:`features-folders-clear`).

:Type: ``never``, ``verified`` or ``verified_and_rejects``
:Default: ``verified``
:Behaviour: ``verified`` deletes photos whose copies are verified again
   first; ``verified_and_rejects`` also deletes rejected photos, which
   have no copy; ``never`` turns the action off. Deleting is permanent and
   only happens when asked.

.. _reference-settings-delete-after-import:

``delete_after_import``
-----------------------

Whether Activity offers to delete the originals of an import folder once
its photos are imported and verified, or deletes each original right after
its verified import (:ref:`features-import-delete-originals`).
Each import folder can override it (``ImportSource.delete_originals``).

:Type: ``never``, ``ask`` or ``immediately``
:Default: ``never``
:Behaviour: ``ask`` offers **Delete originals…** per folder; nothing is
   deleted without a confirmation, and deleting is permanent.
   ``immediately`` deletes each original as soon as its photo is imported
   (or found as a duplicate) and verified, while the import runs, with no
   offer afterwards; switching it on asks for a confirmation in the UI.

.. _reference-settings-folders:

``open_folder``, ``recent_folders``
-----------------------------------

The folder culled in place, and the folders opened recently
(:doc:`/features/folders`). They are changed with the ``open_folder`` and
``open_library`` commands (:doc:`api`), not with ``update_settings``.

:Type: ``open_folder``: absolute path, or ``null`` in the library.
   ``recent_folders``: list of ``{ "path", "opened_at" }``, most recent
   first, ``opened_at`` in seconds since 1970.
:Default: ``null`` and ``[]``
:Behaviour: while a folder is open, ``library_root`` reads as that folder;
   the library folder and ``path_template`` are kept for the library.
   Folders not opened for 30 days are removed from the list at startup.

Where settings are stored
-------------------------

In the catalog database; see :doc:`data-locations`.

API
---

``get_settings``
   No arguments. Returns all settings:

   .. code-block:: json

      { "library_root": null, "path_template": "{year|Undated}/{date}/{name}.{ext}",
        "sidecar_naming": "file_extension",
        "series": { "max_gap_seconds": 30, "max_distance": 16,
                    "group_gap_seconds": 600, "gps_jump_m": 200,
                    "pose_max_deg": 25, "view_max_yaw_deg": 30 },
        "ranking": { "sharpness": 0.6, "exposure": 0.3, "noise": 0.1,
                     "aesthetic": 0.4 },
        "ai": { "provider": "auto" },
        "import": { "rescan_minutes": 5 },
        "auto_pick": { "enabled": true, "min_quality": 0.5,
                       "suggest_rejects": true },
        "taste": { "personal_weight": 0.5, "shared": true },
        "critic": { "enabled": false, "backend": "builtin",
                    "server": "http://127.0.0.1:11434/v1",
                    "model": "qwen3-vl:4b",
                    "preset": "professional", "rubric": null,
                    "background": false,
                    "styles": [
                      { "style": "professional", "run": true, "photos": { "any": [] } },
                      { "style": "amateur", "run": false, "photos": { "any": [] } },
                      { "style": "beginner", "run": false, "photos": { "any": [] } },
                      { "style": "backup", "run": false, "photos": { "any": [] } } ],
                    "intensity": "gentle",
                    "score_weight": 0.25,
                    "potential_weight": 0.15 },
        "idle": { "minutes": 15, "critic": true, "analysis": false,
                  "keep_awake": true },
        "onboarding": { "tour_done": false },
        "open_folder": null, "recent_folders": [],
        "labels": { "pick": "green", "auto_pick": "yellow" },
        "delete_after_copy": "verified",
        "delete_after_import": "never", "pair_view": "image" }

``update_settings``
   Arguments: any subset of the settings. Unknown fields are rejected.
   Returns all settings after the change.

   .. code-block:: console

      $ curl -s -X POST http://127.0.0.1:5174/api/commands/update_settings \
          -d '{"library_root": "/does/not/exist"}'
      {"code":"invalid_arguments","message":"Cannot use `/does/not/exist` as the library folder: it does not exist. Choose an existing folder you can write to."}
