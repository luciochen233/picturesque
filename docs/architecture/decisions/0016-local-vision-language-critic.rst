ADR-0016: Photo Critiques from a Local Vision-Language Model Server
===================================================================

:Status: Accepted
:Date: 2026-10-27

Context
-------

The aesthetic score (:doc:`ADR-0006 <0006-local-ai-with-onnx-runtime>`)
and the personal taste score (:issue:`218`) say *how good* a photo looks,
but not *why*. Amateur photographers learn more from a short critique:
what works, what does not. Vision-language models (VLMs) can write one
from a rubric.

Requirements:

- Photos never leave the machine unless the user points the app at another
  one.
- Every model the app offers or suggests is licensed compatibly with a
  GPL-3.0 application (ADR-0006).
- The app stays small: VLMs are several gigabytes and need a GPU to be
  quick.
- Works with the local LLM servers people already run.

Licenses of the candidates were checked on 2026-10-27 (:issue:`217`):

- **Q-Align / OneAlign** (aesthetic and quality scores from a VLM): the
  code is under the S-Lab License, for non-commercial use only; the
  weights are derived from LLaMA-2 through mPLUG-Owl2. Not offered.
- **ArtiMuse** (CVPR 2026, critique and score): no license on the code
  or weights (all rights reserved), and its dataset is for research only.
  Not offered.
- **Qwen3-VL** 2B, 4B and 8B: Apache-2.0. Offered.
- **Qwen2.5-VL 3B** uses the Qwen Research License (non-commercial), unlike
  the Apache-2.0 7B; it must not be suggested.

Decision
--------

Ask a **local server with an OpenAI-compatible chat API** for critiques:
Ollama (the default, ``http://127.0.0.1:11434/v1``), llama.cpp's
``llama-server`` or LM Studio. The user installs the server and the model;
the app sends one preview (longest edge 768 px, JPEG) with a rubric and
asks for JSON (a rating from 1 to 10, a summary, strengths and weaknesses)
through ``response_format``.

- Off by default; a critique runs only when the user asks for one, one at
  a time, and is cached with the photo's analysis results together with the
  model and a hash of the rubric. Changing either makes old critiques
  stale.
- The rubric is editable; the default covers composition, light, subject
  and moment, colour and technique.
- The app suggests only models it checked (Qwen3-VL, Apache-2.0); any
  model the server has can be chosen, at the user's responsibility.
- The server address is a setting. Settings warn when it is not on this
  computer, since photos are then sent to it.
- The critique's rating is shown, not used for ranking: it is not
  calibrated like the aesthetic score.
- A ``CriticServer`` port in ``picturesque-app`` keeps HTTP and image
  encoding in ``picturesque-infra``.

Alternatives Considered
-----------------------

Bundle llama.cpp
~~~~~~~~~~~~~~~~

Advantages:

- Nothing else to install.

Disadvantages:

- A large native dependency per platform and GPU backend, on top of ONNX
  Runtime; multi-gigabyte model downloads in the model manager.

VLM through ONNX Runtime
~~~~~~~~~~~~~~~~~~~~~~~~

Advantages:

- Reuses ADR-0006's runtime and providers.

Disadvantages:

- Generative VLM exports and their token loops are immature and slow on
  the providers the app uses; quantized models are hard to get.

Ollama's native API
~~~~~~~~~~~~~~~~~~~

Advantages:

- Can list models with sizes and pull them.

Disadvantages:

- Only Ollama speaks it; the OpenAI-compatible API also covers llama.cpp
  and LM Studio.

Dedicated aesthetic VLMs (Q-Align, ArtiMuse)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Advantages:

- Better calibrated scores than a general VLM with a rubric.

Disadvantages:

- Their licenses do not allow use in the app (above).

Amendment: the built-in critic
------------------------------

:Date: 2026-10-28

Requiring users to install Ollama is a hurdle for the amateurs the
critique is for. A spike (:issue:`224`, :repo:`spikes/llama/results.md`)
ran Qwen3-VL 4B Instruct (Qwen's official GGUF files, Q4_K_M with the
Q8_0 vision projector, Apache-2.0) with llama.cpp from Rust
(``llama-cpp-2``, MIT or Apache-2.0): about 20 s per critique on a
16-thread CPU and 10 s on a Radeon 780M through Vulkan, with every reply
valid JSON under a grammar made from the schema.

The app now has a **built-in critic** (:issue:`225`), the default:

- The model files (2.9 GB) are offered in the model manager like the
  other models, with checksums and license, and downloaded on request.
- A helper process, ``picturesque-critic`` (``crates/critic``), runs them
  with llama.cpp. It is started on the first critique, keeps the model
  loaded while critiques follow, and is stopped after five idle minutes.
  It speaks one JSON line per request and reply on stdin and stdout
  (``picturesque_core::critic_protocol``).
- A separate process, because a misuse of llama.cpp's API or running out
  of memory aborts the process with a native assert that Rust cannot
  catch (the spike hit one): it ends one critique, not the app; and the
  model's memory is returned when the helper exits.
- llama.cpp is built with dynamic backends: GPU backends (Vulkan on Linux,
  Metal on macOS) and the best of 14 CPU variants are libraries loaded at
  run time from the helper's folder, so it starts without a Vulkan loader.
  No OpenMP. Software Vulkan drivers are skipped, and the AI acceleration
  setting *CPU only* keeps it on the CPU. On Windows it runs on the CPU for
  now (Vulkan there needs the Vulkan SDK on the build machine).
- The server option stays for users who already run one or want another
  model.

Alternatives for running the model, considered after the spike:

- **llama.cpp in the app's process**: no helper to ship, but a native
  assert or out-of-memory would close the app, and llama.cpp would share
  the process and GPU device with ONNX Runtime.
- **ONNX Runtime**: Qwen3-VL has no native support in onnxruntime-genai,
  which has no Rust binding; ``ort`` would need a hand-written generation
  loop, tokenizer and image preprocessing.

Amendment: background critique
------------------------------

:Date: 2026-10-28

The app can critique the whole library in the background (:issue:`228`,
:ref:`features-ai-critique-background`). Decisions:

- **A separate, slow pipeline**, off by default (``critic.background``). It
  critiques one photo at a time, every photo except rejects, with the same
  model, rubric and backend as on-demand critiques. Its state is in the
  catalog, so it resumes after a restart.
- **Percentile calibration.** Ratings are not calibrated (a model rated an
  ordinary photo 8 and a featured one 7). A photo's critique score is the
  share of the library's critiqued photos rated below it, ties counting
  half; with fewer than 20 critiques, ratings map linearly. The score is
  blended into the aesthetic score by ``critic.score_weight`` (default
  0.25). This amends the Decision: the critique's rating is still not used
  for ranking, but the critique score is.
- **Intensity levels.** ``gentle`` (default: low operating-system priority,
  half the processor threads, waits during imports, analysis and on battery),
  ``when_idle`` (full speed after three minutes without using the app) and
  ``full``. :doc:`ADR-0026 <0026-background-work-and-the-idle-computer>`
  replaced ``when_idle`` by a setting that applies to both others.
- **User critiques interrupt it.** A critique asked for in the loupe
  interrupts the background one, which is retried later. Servers cannot be
  interrupted, so the background critique finishes first there.
- **Key order in the schema.** The critic's JSON Schema is sent with its
  keys in generation order (flaws, strengths, summary, rating): llama.cpp's
  grammar writes them in that order, and the rating is written last so that
  it follows the flaws the model just listed. To keep the order, the
  workspace enables serde_json's ``preserve_order`` feature (adds the
  ``indexmap`` crate, already in the lockfile through schemars; MIT or
  Apache-2.0).
- **Failures.** A critique that fails is skipped until the critic settings
  change. After three failures in a row, or when the server or helper cannot
  be reached, the background critic pauses and tells why instead of trying
  every photo.

Alternatives considered:

- **Blending the absolute rating linearly** into the score: the ratings
  compress to 7 to 8.
- **Replacing the aesthetic score** with the critique: too exposed to the
  model's bias.
- **Running at full speed always**: slows the computer.

Amendment: critique v2
----------------------

:Date: 2026-10-28

The critique also advises (:issue:`231`). Decisions:

- **New fields**, written after the rating: ``issues`` (categories of the
  weaknesses), ``potential`` (the rating after the best RAW editing, at
  least the rating), ``fixable`` (``not_needed``, ``easy``, ``needs_skill``,
  ``not_fixable``), ``fix_steps``, ``improvements`` and ``camera_tips``. The
  schema lists them in that order, after ``rating``, so the verdict follows
  from the flaws already written. The grade anchors are unchanged.
- **Prompt version 4.** The bump makes the background critic redo the
  library once; critiques of version 3 and earlier still parse (the new
  fields default to empty or absent) and are shown as outdated.
- **Context for the prompt.** The prompt names the shot data the catalog
  holds (ISO, shutter speed, aperture, focal length) and whether the
  original is a RAW file or a JPEG.
- **Fixability is advisory.** The model sees a 768 px preview, not the
  RAW file; ``potential`` and ``fixable`` are never used for the score.
- **Larger limits.** The reply grew from about 120 to about 350 tokens:
  the helper's ``max_tokens`` is 768 and its context 3072 tokens.
- **Lenient reading.** An unknown issue or fixability value is dropped, not
  a failed critique.

Amendment: critique presets
---------------------------

:Date: 2026-10-28

The critique can be written for different audiences (:issue:`232`).
Decisions:

- **A ``preset`` setting**: ``professional`` (the existing strict prompt,
  unchanged and the default), ``amateur`` and ``beginner``. A preset
  changes the voice, the different grade anchors and the wording of
  the advice. The JSON schema, its key order and the flaws-first structure
  are the same, since they are what made the rating discriminate.
- **The rubric stays separate.** It remains the user's override of what is
  judged; there is no "custom" preset.
- **The preset is part of the stored rubric key**, so changing it marks
  critiques outdated and the background critic redoes them. For
  ``professional`` the key is computed as before presets, so existing
  critiques stay current and the prompt version is not bumped.
- **Ratings are not comparable across presets.** The critique score uses
  percentiles within the library, which absorbs a uniform shift; mixed
  presets blur it a little.
- **Evaluation.** Measured on 25 featured and 25 ordinary photos (see
  ``spikes/llama/results.md``): the ranking holds (AUC 0.88 for Amateur,
  0.87 for Beginner, against 0.92 for Professional, within the noise of
  about 0.06), and both presets are more forgiving on ordinary photos.

Amendment: RAW potential in the score
-------------------------------------

:Date: 2026-10-28

The critic's ``potential`` now counts for RAW originals (:issue:`233`). It
replaces the v2 decision that ``potential`` and ``fixable`` are never used
for the score, for ``potential`` only; ``fixable`` and ``fix_steps`` stay
advisory. Decisions:

- **A ``critic.potential_weight`` setting**, 0–1, default 0.15; 0 turns it
  off. For a RAW original the rating moves that share of the way toward the
  potential: ``effective = rating + (max(potential, rating) - rating) *
  weight``, clamped to 1–10, not rounded. A RAW+JPEG pair counts as RAW
  because the RAW is still there to edit; a JPEG-only photo never does.
  There is no effect when the potential is missing, below the rating, or the
  weight is 0.
- **Blend before the percentiles.** The effective ratings are the
  population the library percentiles are computed over, so the score keeps
  one unit.
- **Nothing is stored.** Scores are rebuilt from the stored critiques on
  every series recompute, so changing the weight needs no schema change,
  never marks critiques outdated and never reruns the model.
- **A reason.** "Why this score" adds an Info reason only when the rating
  was raised, e.g. "Rated as a RAW file: the critic's 6 is raised toward the
  8 it could reach after editing".
- **Weakness.** The model sees a preview of about 768 px, not the RAW data,
  so it cannot judge clipped highlights, noise floor or dynamic range. Its
  potential is a guess, which is why the default is low and 0 disables it.

Amendment: Library insights (#234)
----------------------------------

:Date: 2026-10-29

The stored critiques are summarized for the whole library
(:issue:`234`, :doc:`/features/insights`) by the read-only
``library_insights`` command. Decisions:

- **Pure aggregation in core, no model call.** ``core::insights`` does the
  arithmetic; ``app::insights`` maps stored critiques in and the result
  out. It works whether critiques are on or off and includes rejects and
  outdated critiques.
- **"Now" is the newest capture date** among critiqued photos. The result
  is deterministic and needs no clock port.
- **The half-life is a constant** (``HALF_LIFE_DAYS``, 365 days), not a
  setting. A critique's weight halves every half-life; undated photos weigh
  0.5 and stay out of the trend.
- **Issue statistics only from prompt v4+ critiques**, the ones that have
  ``issues``. Older critiques count toward ratings and the trend only.
- **Deferred.** A coaching text summary from a text-only model is a
  possible follow-up and is not built.

Amendment: gear-aware critic and insights advice
------------------------------------------------

:Date: 2026-10-29

- **Prompt version 4 -> 5.** The request now names the camera body and
  lens from the EXIF (for example "Gear: Sony ILCE-7M4 with FE 35mm
  F1.8.") besides ISO, shutter, aperture and focal length. The system
  prompt of all three presets (shared ``GEAR_NOTE``) tells the model to
  connect the settings to the weaknesses and to name, in ``camera_tips``,
  the setting to change and a value to try, using only what the lens name
  tells it. Camera and lens are EXIF text and go only to the local model;
  no GPS, no file names.
- **Finer problem tags:** overexposed, underexposed, missed_focus,
  motion_blur, subject_placement, subject_cut_off, busy_background, noise,
  colour, horizon, light, timing, other. The coarse exposure, focus and
  composition stay readable for stored critiques but are no longer asked
  for. Every stored critique becomes outdated (still shown, still counted
  in Insights) and is redone by the background critic or on refresh.
- **Insights advice.** ``library_insights`` gains ``advice``, computed by
  fixed rules in ``app::insights::advice`` (no model): at least 3
  critiques and a weighted share of at least 10%, at most 5 pieces, a
  fixed remedy per problem kind plus a settings sentence from the
  strongest lift when the range makes it true.
- **Not re-evaluated.** The version 5 prompt was not run on the Commons
  set: its AUC and rating calibration are unmeasured. The figures above
  are for earlier prompt versions.

Amendment: the instructions are read once
-----------------------------------------

:Date: 2026-12-26

The instructions have grown to about 1,400 tokens, three times the photo's,
and come before the photo, so they are the same for every critique with a
preset and rubric. The helper keeps the model's state after them (about
200 MB) and restores it into each photo's new context instead of reading them
again: on an M1 Max, 1.7 s less per critique, about a quarter. The state is
used only for exactly the same text; with another preset or rubric they are
read again. The prompt is unchanged, so the prompt version is not bumped: six
photos got the same critiques, word for word, as without it.

Alternative considered: keeping one context and removing the photo's part of
its memory after each critique. It saves the copy, but the context borrows the
model, and a fresh context per photo cannot carry anything over.

Amendment: several styles, each for its own photos
--------------------------------------------------

:Date: 2026-12-26

One critique per photo in one style was not enough: how good a photo is and
whether it is worth storing for decades are different questions, asked of
different photos. Decisions:

- **A style is a question, not only a voice.** ``backup`` joins the three
  presets. It rates from 0 to 10 how much a photo is worth keeping, with
  criteria and a reply format of its own.
- **One stored critique per photo and style**, under an analyzer name per
  style (``critique:backup``). The table's key, photo and analyzer, already
  allows it, so migration 30 only renames the existing rows after the style
  in the settings. A critique by a style chosen earlier shows as outdated, as
  before.
- **Each style has a rule** for the photos the background critic gives it: any
  of several groups, each with conditions that must all be met. That covers
  every combination of "and" and "or" while it stays readable as a sentence.
  Conditions reuse the library's filters, so a rule finds what the library
  would show.
- **The main style** (``preset``) alone feeds the critique score, so the
  score means the same as before. ``backup`` cannot be it.
- **The background critic plans critiques, not photos**, and goes style by
  style within a priority group: changing the instructions costs about 1.7 s
  each time.

Alternatives considered: a table for critiques of its own (cleaner, but it
moves data for no new ability); free text rules or an expression language
(more to learn and to get wrong); one prompt that answers every style's
question at once (cheaper, but the small model's ratings then follow each
other, and each question could not have its own photos).

Amendment: instructions rewritten for every style
-------------------------------------------------

:Date: 2026-12-26

With version 6 most photos of a library got one of two ratings, weaknesses
were often only the name of a flaw ("subject_placement"), and many photos had
no strength at all. Decisions for **prompt version 7**:

- **Points are sentences about this photo**: the thing, where it is and what
  it does to the picture. The names of flaws appear only under ``issues``.
  The schema asks for at least one weakness and one strength.
- **A hidden step before the rating.** ``better_than``, 0 to 100, places the
  photo among 100 others; each style reads its own scale from it. It is not
  stored.
- **The shot data are no evidence.** A high ISO is no flaw unless grain is
  visible.
- **Backup-worthy names who and what first** (``who``, ``what``, not stored)
  and rates by what would be lost with the photo. Its request has no camera
  and no settings, and the custom rubric is neither in its instructions nor
  in its rubric key.
- **What the model cannot do is checked in code**, not asked for. Naming an
  error in the instructions can cause it: a sentence saying that a small copy
  always looks a little soft, and that this is no flaw, raised the photos
  called out of focus from 7 of 15 to 12. And telling it does not always
  help: a subject off the centre was named a flaw in 11 of 15 critiques, and
  still in 8 once the instructions said that it is none. So the app drops
  claims of slight softness, flaws that say no more than "off-centre", apertures the lens does not have, a lower ISO for low light
  and edits that are no edits.

Measured with the built-in model on 36 photos: 25 of an indoor party, 5
sceneries and 6 frames without a picture (black, blurred, a wall, a note, a
receipt, a screenshot). The order to compare with is one person's, written
down before the first run; the correlation is Spearman's.

.. list-table:: Version 6 -> version 7
   :header-rows: 1
   :widths: 40 20 20 20

   * -
     - Professional
     - Amateur
     - Beginner
   * - Lowest, median, highest rating
     - 1, 4, 8 -> 1, 3.4, 6.5
     - 1, 4, 5 -> 1, 4.2, 5.8
     - 1, 5, 6 -> 1, 6.5, 8.5
   * - Standard deviation, the 30 real photos
     - 1.7 -> 1.0
     - 0.5 -> 1.1
     - 0.5 -> 1.1
   * - Correlation, all photos
     - 0.61 -> 0.59
     - 0.30 -> 0.54
     - 0.53 -> 0.68
   * - Correlation, the 30 real photos
     - 0.43 -> 0.29
     - -0.05 -> 0.20
     - 0.20 -> 0.67

Professional says more useful things than before but does not rate better: its
ratings spread less. With 30 photos a correlation is only known to about 0.2,
so only Beginner's gain on real photos is clear. Backup-worthy reached 0.84 on
all photos and 0.71 on the real ones; plain photos of people got 8.6 on
average, good-looking photos of nothing in particular 2.0. It uses 3 to 5
rarely.

These photos were also used to choose between wordings, so the numbers flatter
version 7 a little. The Commons set of the earlier versions was not used.

Amendment: other languages (2026-12-26)
---------------------------------------

Critiques can be read in Simplified Chinese. The model still judges the photo
and writes in English, with the same prompt as before; the app checks that
text; then the model translates it, in a second request without the photo.

Asking for Chinese in the first place was tried and dropped. The same model
rated the same photos lower: of five amateur critiques written both ways, two
had the same rating and three were 1.3 to 2.9 points lower in Chinese.
Ratings, and the scores and suggestions made from them, must not depend on
the language of the interface. The checks of flaws and advice
(``prompt/tips.rs``) would also have needed the words of every language.

A stored critique keeps its English text and its translations side by side
(``translations``, by language code), so changing the language back costs
nothing. A missing translation does not make a critique outdated: translating
a whole library takes hours, and what the English text says is still true. The
background critic translates existing critiques only when told to
(``critic.translate_existing``), without judging the photos again. When a
translation fails, the critique is kept in English. A translated piece of
advice that names a number the English one lacks is left out: the model
sometimes adds an example, such as an aperture the lens does not have.

A language needs its name and a few lines on terms and tone in
``crates/app/src/language/``. The cost is a second reply per critique, a few
hundred tokens.

Consequences
------------

Positive
~~~~~~~~

- Readable reasons for amateurs, with no new native dependency.
- Users choose the model size that fits their hardware.

Negative
~~~~~~~~

- With the server option, users must install and run a server and a model
  themselves (the built-in critic, added later, needs neither).
- The built-in critic adds about 80 MB of llama.cpp libraries to every
  installer, a C++ build with CMake (and, for Vulkan, ``glslc`` and
  SPIRV-Headers) to every build machine, and minutes to a clean build.
- Critiques are slow on a CPU (tens of seconds) and vary between models.

Risks
~~~~~

- A server on another machine receives photos; mitigated by the warning
  and the default loopback address.
- Servers differ in their support for ``response_format``; replies are
  parsed leniently (the first JSON object in the text).

References
----------

- `Ollama OpenAI compatibility <https://docs.ollama.com/api/openai-compatibility>`_
- `Qwen3-VL <https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct>`_
