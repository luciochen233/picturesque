.. _features-ai:

Local AI
========

Picturesque runs machine-learning models on your computer to judge and
search photos; photos never leave it
(:doc:`ADR-0006 </architecture/decisions/0006-local-ai-with-onnx-runtime>`).
Models run with ONNX Runtime, on the CPU everywhere and on the GPU where
one is supported.

Acceleration
------------

In **Settings → AI acceleration**, choose where models run:

.. list-table::
   :header-rows: 1
   :widths: 25 75

   * - Choice
     - Runs on
   * - Automatic (default)
     - DirectML on Windows, Core ML on Apple Silicon, the CPU on Linux.
       WebGPU is used only when chosen: on a computer without a working
       Vulkan driver for its GPU it runs on a software driver, more than
       ten times slower than the CPU.
   * - CPU only
     - The CPU. Works on every processor with AVX2 (2013 and later); on
       older ones AI is unavailable and Settings says why
       (:doc:`/architecture/decisions/0015-onnx-runtime-loaded-at-first-use`).
   * - DirectML
     - The GPU on Windows (DirectX 12)
   * - Core ML
     - The Neural Engine and GPU on Apple Silicon Macs
   * - WebGPU
     - The GPU through Vulkan on Linux, or Metal on Apple Silicon Macs.
       On Linux with a supported GPU, analysis is faster and the CPU stays
       free: on an AMD Radeon 780M about 1.4 times as fast as the CPU
       (:doc:`/development/benchmarks`).

Only the providers your build supports are offered:

- **Linux** (x86-64): WebGPU, CPU
- **Windows**: DirectML, CPU
- **macOS** (Apple Silicon): Core ML, WebGPU, CPU. Intel Macs are not
  supported yet: ONNX Runtime has no prebuilt binaries for them.

Below the choice, Picturesque shows where models really run. It checks by
running a tiny test model, so a provider that is compiled in but does not
work on your hardware (for example, no Vulkan driver) is detected. If the
chosen provider fails, models **fall back to the CPU** and the reason is
shown. Changing the choice takes effect for models loaded afterwards.

Core ML prepares each model for your Mac the first time it is used, which
takes about 15 seconds for the CLIP image encoder. The result is kept in a
hidden folder (``.coreml``) beside the model, and later starts take under a
second. It needs about as much disk space again as the model, is made anew
when the model or the AI runtime changes, and is deleted with the model.

.. _features-ai-models:

Models
------

Models are not bundled with the app. **Settings → AI models**
lists the models Picturesque can use, what each is for, its download size
and its **license** (with a link to the full text) and source. Every model
offered has a license that allows its use in a GPL-3.0 application.

- **Download** fetches the model once. Each file is checked against the
  size and SHA-256 checksum Picturesque expects; a corrupt or tampered
  download is rejected, nothing of it is kept, and **Retry** starts over
  (files that were already complete are kept). Each file may take up to
  an hour to download, enough for slow connections; a download that
  takes longer fails and can be retried.
- After that, models are used **offline**: Picturesque contacts the
  network only when you press Download.
- **Cancel** stops a download; **Remove** deletes a model's files, with
  what Core ML prepared from them.
- When a model is updated, the new version is downloaded next to the old
  one, which is then deleted. Results computed with the old version are
  recomputed.

Available models:

.. list-table::
   :header-rows: 1
   :widths: 30 15 55

   * - Model
     - Size
     - Used for
   * - CLIP ViT-L/14 image encoder (OpenAI; MIT)
     - 1.2 GB
     - Understanding what photos show: the aesthetic score, similar
       photos, text search
   * - CLIP ViT-L/14 text encoder (OpenAI; MIT)
     - 496 MB
     - Text search (with the image encoder)
   * - YuNet face detector (MIT), MediaPipe face mesh and SFace face
       recognition (Apache-2.0)
     - 44 MB
     - Faces, closed eyes, face sharpness, and telling people apart in
       series
   * - RTMO-s body7 pose model (OpenMMLab; Apache-2.0)
     - about 40 MB
     - Body poses for series (:ref:`features-ai-pose`)
   * - Qwen3-VL 4B, built-in critic (Apache-2.0)
     - 2.9 GB
     - Critiques of photos (:ref:`features-ai-critique`)

Models are stored in the ``models`` folder of the application data folder
(:doc:`/reference/data-locations`), one folder per model and version.

.. _features-ai-embeddings:

Image embeddings
----------------

Once the CLIP model is downloaded, background analysis
(:ref:`features-library-analysis`) also runs it on every photo, photos on
screen first. It turns each photo into an **embedding**: 768 numbers
describing what the photo shows, so photos of similar subjects get similar
embeddings. Photos analyzed before the download are processed then; until
the model is downloaded, analysis does not wait for it.

The photo's preview is scaled so its shorter side is 224 pixels and the
centre square is used, as CLIP was trained. Embeddings are stored in the
catalog with the model version and recomputed when the model changes.

**Similar photos** are found by comparing embeddings (cosine similarity)
across the whole library in memory, which takes milliseconds for 10,000
photos (``similar_photos``, :doc:`/reference/api`). The library shows them
from :issue:`48`.

On a laptop CPU (Ryzen 7 PRO 7840HS) a photo takes about a third of a
second, so a 10,000-photo library is analyzed in about an hour in the
background; a supported GPU is faster (:doc:`/development/benchmarks`).

.. _features-ai-aesthetic:

Aesthetic score
---------------

The **aesthetic score** estimates how good a photo looks to people:
composition, light, subject and mood, not only technical quality. It comes
from the improved LAION aesthetic predictor (Apache-2.0), a linear model on
the CLIP embedding trained on hundreds of thousands of human ratings from
1 to 10.

The loupe shows it as **Aesthetic** in percent: the rating mapped linearly
from 4.5 (0%) to 6.5 (100%), which covers almost all photos; ordinary
snapshots typically land around 30% and outstanding photos around 60%.
The rating itself is shown when you point at the score.

On a sample of 150 Wikimedia Commons *Featured pictures* and 150 random
Commons photos, a featured photo scores higher than an ordinary one 80%
of the time, against 66% for the technical score
(:repo:`spikes/aesthetic/results.md`). It judges looks only: it does not
know which shot of a series you prefer or which moment matters to you.

.. _features-ai-taste:

Your taste
----------

The aesthetic score knows what people in general like. Picturesque also
learns what **you** like, from your own decisions: once at least 10
analyzed photos are picks and 10 are rejects, it learns a **personal
taste model** and gives every photo a **Your taste** score, how much it
looks like the photos you pick rather than the ones you reject. Nothing is
downloaded and nothing leaves your computer: the model is a small linear
model on the CLIP embeddings background analysis already computed.

- **It keeps learning.** Whenever picks or rejects change, the model is
  retrained in the background with the series, in well under a second for
  a few hundred decisions and about a second at most (it uses at most
  1,000 picks and 1,000 rejects). Only flags count: stars, auto-picks and
  best-photo choices do not.
- **Across folders.** When you cull folders in place, each folder has its
  own catalog, but your taste does not: the picks and rejects of every
  folder and of the library teach the same model, so a new folder starts
  already trained. For this the main catalog keeps one row per decided
  photo: the photo's content hash, its CLIP embedding, pick or reject and
  capture time, never a name or a path. Taking a decision back removes its
  row. **Settings → Your taste → Learn from every folder** (on by default)
  turns it off, and then only the open folder's decisions count. Photos
  decided before this existed join when their folder is next opened.
- **Blended into the aesthetic score.** The aesthetic score used for
  ranking, sorting, auto-pick and the **Aesthetic** filter is the general
  score blended with yours, half and half by default. **Settings → Your
  taste** (:ref:`reference-settings-taste`) changes the share, from 0 %
  (general score only) to 100 % (your taste only).
  The loupe shows the general **Aesthetic** score and **Your taste**
  separately.
- **Why this score** says *Like the photos you pick* above 70 % and *Like
  the photos you reject* below 30 %.
- **Settings → Your taste** says how many decisions it learned from and
  how well it **agrees** with you: how often it scores one of your picks
  above one of your rejects, measured on decisions it did not learn from
  (cross-validation); before that, how many more it needs. The API has it
  as ``taste_status`` (:doc:`/reference/api`).

It learns what distinguishes your picks from your rejects, so it is most
useful when you cull consistently. Rejecting the weaker frames of a burst
also teaches it; picking only in one genre and rejecting only in another
teaches it to prefer that genre.

On the Commons sample of the general score (featured as "picks", ordinary
as "rejects"), 40 picks and 40 rejects were enough to rank held-out photos
better than the general score (AUC 0.89 against 0.79), and blending both
reached 0.91. With the opposite taste, which the general score gets
backwards (0.21), it learned that just as well
(:repo:`spikes/taste/results.md`).

.. _features-ai-critique:

.. _features-ai-pose:

Pose and subject
----------------

(:doc:`ADR-0019 </architecture/decisions/0019-hierarchical-series>`)

With series grouped by a fixed pause, two more analyses split them further
(:ref:`features-series-hierarchy`); smart series
(:doc:`ADR-0023 </architecture/decisions/0023-smart-series>`) do not use
poses:

- **Pose.** Once the RTMO-s body7 model is downloaded, background analysis
  also runs it on every photo. It finds the people and their 17 body
  keypoints, in a single pass at 640 × 640 pixels; the largest confident
  person, with their keypoints and the share of the frame they fill, is
  stored as analyzer ``pose``. Poses are compared by joint angles, which do
  not change with zoom or framing; series use them as planned in
  :ref:`features-series-hierarchy`. It is switched by ``ai.pose``
  (:ref:`reference-settings-ai`). Face analysis also stores each face's head
  yaw, in degrees (0 facing the camera, positive toward the right of the
  image), from how far the line between the cheeks of the face mesh leans
  out of the image plane in the mesh's 3D landmarks; a tilted head does not
  count as a turn. Series order a person's views by this yaw.
- **Subject.** A photo is a *person* photo when the pose model or the face
  detector finds a person, an *animal* photo when CLIP, comparing the
  stored image embedding with fixed text prompts (person, animal, dog, cat,
  bird, horse, car, street, landscape, building, food, object), favors the
  animal prompts, and *other* otherwise. Photos not analyzed yet, or
  without the CLIP text model, are *other*. The subject cannot be changed
  by hand yet.

Critiques
---------

A score says how good a photo is; a **critique** says why. Picturesque can
ask a vision-language model running on your computer for one: a rating
from 1 to 10, a one-sentence summary, what works and what does not, and
advice (:doc:`ADR-0016 </architecture/decisions/0016-local-vision-language-critic>`).

Critiques are **off by default**. Two ways to get them:

- **Built-in** (default): Picturesque runs Qwen3-VL 4B itself.
  Download *Qwen3-VL 4B (built-in critic)* (2.9 GB, Apache-2.0) in
  **Settings → AI models**, then turn on *Critique photos with a local
  vision-language model* in **Settings → AI critic**. Nothing else to
  install.
- **A model server you run**: choose it in **Settings → AI critic**, for
  example `Ollama <https://ollama.com>`_ with ``ollama pull
  qwen3-vl:4b``. Useful if you already run one or want another model.

Then the loupe's info panel has a **Critique this photo** button. The
critique is kept with the photo and shown whenever you come back to it;
**Ask again** asks for a new one. After choosing another model or rubric,
earlier critiques stay visible, marked as written by an earlier model or
prompt, until you ask again. A photo can have one critique in each
**style** (:ref:`features-ai-critique-presets`); a menu chooses which one
is shown, or asks for one that is not there yet.

The advice has four parts. Each flaw has a **category** (overexposed, underexposed, missed focus,
motion blur, subject placement, subject cut off, busy background, noise,
colour, horizon, light, timing or other; the coarse exposure, focus and
composition kinds of earlier critiques stay readable but are no longer
asked for). For a RAW
file the critic estimates the **potential**, the rating the photo could
reach after the best editing (exposure, white balance, crop, noise
reduction), says whether the flaws are **fixable** (not needed, easy,
needs skill, not fixable) and lists up to three **fix steps**. It also
suggests up to three **improvements** to the photo itself (framing, light,
moment) and up to three **camera tips** for the next shot. The critic is
told the photo's ISO, shutter speed, aperture and focal length when the
file records them, and the camera body and lens from the EXIF (for
example "Gear: Sony ILCE-7M4 with FE 35mm F1.8."), and whether the lens was
wide open, when its name says how far it opens. Each camera tip names the
setting to change and a value to try. Camera and lens go only to the local model, with no
GPS and no file names. It is also told whether the original is a RAW file or a JPEG, so
the tips can fit. The model judges from a small preview, so the fixability
and the potential are advice, not a promise. The fixability does not change
the score; the potential does for RAW originals, with a small weight
(:ref:`features-ai-critique-score`).

The built-in critic runs in a helper process that starts with the first
critique, keeps the model loaded while you keep asking, and stops after
five idle minutes, returning its memory (about 5 GB on the CPU). After
background critiques it stops at once. It uses the GPU through Vulkan (Linux) or Metal (macOS) when there is one, unless
**AI acceleration** is *CPU only*; on Windows it uses the CPU. On a Ryzen
7 PRO 7840HS a critique takes about 16 s on its Radeon 780M; the time on
the CPU has not been measured. On an M1 Max it takes 9 to 15 s, and about 5 s
in the *Backup-worthy* style. The first
critique also loads the model (a few seconds) and reads the instructions,
which are the same for every photo; the helper remembers them (about 200 MB
of memory), so later critiques only read the photo. If the helper fails, only
that critique fails.

.. list-table:: Suggested models for a server (all Apache-2.0)
   :header-rows: 1
   :widths: 25 15 60

   * - Model
     - Download
     - Notes
   * - ``qwen3-vl:2b``
     - 1.9 GB
     - Fastest; fine on a laptop CPU, shallower critiques.
   * - ``qwen3-vl:4b`` (default)
     - 3.3 GB
     - Good critiques, about 8 GB of memory.
   * - ``qwen3-vl:8b``
     - 6.2 GB
     - Best critiques; wants a GPU or 16 GB of memory.

- **Any OpenAI-compatible server works**: Ollama (default address
  ``http://127.0.0.1:11434/v1``), llama.cpp's ``llama-server`` (for example
  ``http://127.0.0.1:8080/v1``) or LM Studio. Any vision model the server
  has can be chosen; check its license yourself. Picturesque suggests only
  models whose license it checked: Q-Align/OneAlign (non-commercial code,
  LLaMA-2 weights), ArtiMuse (no license) and Qwen2.5-VL 3B (research
  license) are not suggested.
- **Privacy.** Only the photo's preview, shrunk to 768 pixels and stripped
  of all metadata (no EXIF, GPS or XMP), is given to the model, and only
  when you ask. The built-in critic never uses the network. If a server's
  address is not on this computer, the photo goes to that machine;
  Settings warn about it. With a server, the photo's shot data (ISO,
  shutter speed, aperture, focal length, and whether the original is a RAW
  file or a JPEG) is sent as text together with the image; no GPS, file
  path or file name is.
- **The rubric** tells the model what to judge: by default composition,
  light, subject and moment, colour and tone, and technique. Write your own
  in Settings to focus on what you are learning; *Use the default rubric*
  goes back. *Backup-worthy* has criteria of its own.
- Settings suggest checked models with their size and license; click one
  to use it. Any model the server has can be typed in.
- Settings warn when the server address is not on this computer.
- **Speed.** One critique at a time. With a server, the time depends on
  the server and model.
- The rating is a second opinion in words. Ratings are not calibrated like
  the aesthetic score and models differ from each other, so ratings are not
  compared directly. Ranking uses the **critique score** instead
  (:ref:`features-ai-critique-score`).

How strict it is
~~~~~~~~~~~~~~~~

Asked for a rating outright, a small model gives nearly every photo the
same one. So the critic writes the flaws first, then the strengths and the
summary, then how many of 100 ordinary photos this one beats, and only then
the rating, on its style's own scale. The number out of 100 is a step of the
reply and is not kept. An ordinary photo gets 3.5 to 5 from *Professional*, 4
to 5.5 from *Amateur* and 5 to 6.5 from *Beginner*; 8 or more is rare.

Each flaw and strength is a sentence about this photo: the thing, where it is
and what it does to the picture. A subject away from the centre is not a flaw
in itself. The shot data are no evidence either: ISO 6400 is no flaw unless
grain is visible.

Small models get some things wrong whatever they are told, so the app checks
each reply and drops, without showing or storing them:

- flaws that call something *slightly* soft: the model sees a copy of 768
  pixels, in which that cannot be told;
- flaws that only say the subject is off-centre, unless something is cut off
  or hidden by it. The model says this of most photos;
- tips that suggest the setting the photo was already shot with, or an
  aperture the lens does not have ("f/2.8" for a 24-120mm f/4);
- tips that contradict themselves: a larger f-number for a shallower depth
  of field or a calmer background, a lower ISO for low light, a higher ISO
  without noise;
- for a landscape, architecture or street photo, tips that ask for a blurred
  background or a wider aperture. The model names the kind of photo
  (``scene``) before it advises;
- fix steps that are no edits, such as a new shot or a crop "to include"
  something.

What is left can still be wrong. Take it as a second opinion.

The instructions have a version. When it changes, every earlier critique is
marked as outdated; it is still shown, still counts in the score and in
Insights, and is redone by the background critic, last, or when you ask
again. The present version is 7, with new instructions for every style.
Critiques from before version 4 have no advice, those from before version 5
only the coarse problem kinds.

How the versions compare, and on which photos, is in :doc:`ADR-0016
</architecture/decisions/0016-local-vision-language-critic>`. The older
measurements, on 50 Wikimedia Commons photos, are in
``spikes/llama/results.md``; version 7 has not been measured on those.

.. _features-ai-critique-language:

The language of critiques
~~~~~~~~~~~~~~~~~~~~~~~~~

Critiques are shown in the language of the interface, English or Simplified
Chinese, or in the one chosen in **Settings → AI critic**, **Write critiques
in**. Critiques you already have stay as they are: a photo gets one in the new
language when you ask again, and the background critic uses it for everything
it still has to write. To have the background critic translate the ones you
have too, turn on **In the background, also translate the critiques you
already have**.

The model judges every photo in English and then translates its own text, so
the language changes neither the rating nor the scores (:doc:`ADR-0016
</architecture/decisions/0016-local-vision-language-critic>`). The English
text is kept: switching back to English shows it at once. The second step
makes a critique take longer. Search by description works in English only.

.. _features-ai-critique-presets:

Styles: what a critique is about
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

**Settings → AI critic** lists four styles. Any number of them can run, and
each keeps its own critique of a photo, so they never overwrite each other.

Three judge how good the photo is, on a scale of 1 to 10. They ask for the
same reply (flaws first, then the rating, then the advice) and differ in
voice, in how forgiving the rating is and in how the advice is worded:

- **Professional**: a strict juror with a formal vocabulary. Use it to pick
  the best photos from a large library.
- **Amateur**: a demanding but fair coach for an enthusiast, with concrete
  improvements and camera settings.
- **Beginner**: an encouraging teacher. Plain language, photography terms
  explained, the single easiest fix first.

The fourth asks another question:

- **Backup-worthy**: how much the photo is worth storing for the long term,
  from **0** (deleting it would not matter) to **10** (definitely keep),
  however good it is as a photo. People, occasions, places and moments that
  cannot be photographed again count; an accidental frame, a receipt or a
  screenshot does not, nor does scenery that anyone could photograph again. A
  blurred photo of a grandparent can be worth more than a flawless sunset.
  The camera and the settings do not matter, so the model is not told them. It gives reasons to keep the photo and reasons it
  could go, and no editing or camera advice. The model sees one photo at a
  time, so it cannot know that you have ten more like it: let the style run
  for the best photo of each series only.

It is advice. Nothing is deleted, flagged or moved because of it.

The **main style** is the one whose ratings count in the aesthetic score
(:ref:`features-ai-critique-score`): one of the first three, since
Backup-worthy does not say how good a photo looks. The score compares
ratings within the library, so a softer or tougher style does not distort
the ranking. After choosing another main style, photos without a critique in
it have no critique score until they get one.

The custom **rubric** decides what the first three judge. Backup-worthy has
criteria of its own and does not use it.

.. _features-ai-critique-rules:

Which photos a style runs for
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Each style has its own rule for the photos the background critic gives it,
or does not run at all. Without a rule it runs for every photo except
rejects. A rule can ask for:

- the photo's flag: picked, picked by the app, or no flag yet;
- at least so many stars;
- the best photo of its series (photos in no series count as best);
- the file type: RAW, JPEG, HEIF, PNG, TIFF or WebP. A RAW+JPEG pair is
  both;
- the camera or the lens, by part of its name: ``Z8``, ``Z 8`` and
  ``iphone`` all work, and ``Z 5`` does not find a ``Z 50``;
- a range of focal length, ISO, shutter speed or aperture. *50 mm or wider*
  is a focal length up to 50 mm. It is the number the lens says, not
  converted for smaller sensors, so nearly every phone photo is wider than
  50 mm;
- the number of faces, once the face models have looked at the photo;
- a project. Projects belong to one library, so do not use this condition
  when you also cull other folders in place: the critic settings are shared.

Conditions in one group must all be met; a photo is taken when it meets any
one of the groups. "Picked, or iPhone photos with 4 stars or more" is two
groups. The settings write the rule out in words, offer the common conditions
as buttons, and show how many photos it finds while you change it.
A photo that does not say, for example a scan without a camera, does not
meet a condition on it.

A rule is only for the background critic. In the loupe you can ask for a
critique in any style for any photo.

.. _features-ai-critique-background:

Background critique
~~~~~~~~~~~~~~~~~~~

Picturesque can critique the whole library in the background, so that
every photo has a critique to compare. It is **off by default**: turn it
on in **Settings → AI critic** (:ref:`reference-settings-critic`), once
critiques are on. It works with the built-in critic and with a model
server, and uses the same model, rubric and backend as the critiques you
ask for. It writes one critique at a time, in every style that is set to
run, for the photos of that style's rule
(:ref:`features-ai-critique-rules`), never for rejects.

While it works, a second pill in the top right corner, next to the
analysis pill, shows ``Critique N / M``: critiques that are up to date out
of all it covers. A photo that two styles run for counts twice. It says why
it waits when paused, and the **Activity** tab has a *Critique* section
with the same count, each style's own when several run, the time per
critique, the time left and the critiques that failed.

It is a separate, slow pipeline. The order is:

1. Photos on screen first, in all their styles; the library's
   ``prioritize_analysis`` call also prioritizes their critiques.
2. The best photo of each series, and the picks.
3. Photos in no series.
4. The rest of each series.

Within each group it goes style by style, the main style first, because
the model reads the instructions again when the style changes, and newest
photos first within a style. A critique written by another model or rubric,
or with an older prompt version, is kept and counts in the score until it
is redone; such critiques are redone only after every missing one is
written.

The rules are looked at again before each critique, so picking a photo
while it works is enough to get it critiqued. When everything is done, a new
pick, star or setting starts it again at once, and a change of a series or
project within half a minute. A critique whose photo no longer meets the rule
is kept, but not redone.

All its state is in the catalog, where critiques are stored with the
analysis results, so after a restart it carries on where it stopped. A
critique that fails is skipped until the critic settings change; the
photo's other styles are not.

The intensity setting (``critic.intensity``) in **Settings → AI critic**
sets how hard it works:

- **Gentle** (default): runs the built-in helper at low operating-system
  priority and with half the processor's threads. It waits while photos
  are being imported or analyzed, and while the computer runs on battery.
  Battery is detected on Linux, macOS and Windows; where the power source
  cannot be read, it counts as mains.
- **Full**: full speed.

At either intensity it waits, by default, until nobody uses the computer
(:ref:`features-background-idle`).

Changing the intensity restarts the built-in helper; the model reloads in
a second or two. A critique you ask for in the loupe interrupts the
background one, which is retried later. A server cannot be interrupted, so
with a server your request waits until the background critique finishes
its current photo.

More about the background critic:

- Rejected photos are not critiqued and do not count in the percentiles.
- A critique you ask for in the loupe is shown at once and updates the
  scores.
- On shutdown, a critique in progress is cancelled and redone later.
- A critique you ask for while the background one works restarts the
  built-in helper once, because the background critique runs at low
  priority. The model reloads in a second or two.
- After three failed critiques in a row, or when the server or the
  built-in critic cannot be reached, it pauses and shows why in
  **Settings → AI critic**.

The speed depends on the hardware. On an AMD Radeon 780M with Vulkan a
critique took 16.4 s on average and 28 s at most (prompt version 4). A
library of 10,000 photos takes about 45 hours on that GPU. The CPU time
was not measured again for version 4 and is longer. That is why the
feature is off by default and gentle by default.

**Settings → AI critic** shows the progress: how many critiques are written
out of how many, how many are to redo, about how long is left, why it is
paused if it is, *Critiquing now* while it works, and *Done* when it is
finished. The API has the same figures as ``background_critique_status``
(:doc:`/reference/api`).

.. _features-ai-critique-score:

Critique score
~~~~~~~~~~~~~~

Ratings are not calibrated: a model may rate an ordinary photo 8 and a
featured one 7. So each photo's **critique score** is the share of the
library's critiqued photos that it is rated above, ties counting half. A
score of 80 % means the photo is better than 80 % of your critiqued photos.
With fewer than 20 critiques, the rating maps linearly instead, from 1 to
10 onto 0 to 100 %.

For a RAW original (a RAW+JPEG pair counts as RAW; a JPEG-only photo
never does) the rating first moves toward the critic's **potential**, the
rating it could reach after editing, by ``critic.potential_weight`` (default
15 %, 0 turns it off)::

   effective = rating + (max(potential, rating) - rating) * weight

The result is clamped to 1–10 and not rounded. This happens before the
percentiles are computed, so the library's population is all effective
ratings. It has no effect when the potential is missing (critiques from
older prompts), is below the rating, or the weight is 0. Nothing is stored:
scores are rebuilt from the stored critiques whenever series are
recomputed, so changing the weight never marks critiques outdated and never
reruns the model. The fixability and fix steps are not used. The weight is
low because the model sees a small preview (about 768 px), not the RAW data,
so it cannot judge clipped highlights, the noise floor or the dynamic
range; its potential is a guess.

The loupe shows it in a **Critic** row, and **Why this score** adds *The
critic ranks it among your best (top N%)* at 80 % or more, where N is 100
minus the critique score in percent (at least 1), and *The critic ranks it
below most of your photos (bottom N%)* at 20 % or less, where N is the
critique score in percent (at least 1). With fewer than 20 critiques the
score is the rating mapped linearly, so N then reflects the rating, not a
rank. When the potential raised a RAW photo's rating, **Why this score**
also says, for example, *Rated as a RAW file: the critic's 6 is raised toward
the 8 it could reach after editing*.

The critique score counts for ``critic.score_weight`` of the aesthetic
score; the default is 25 %, and **Settings → AI critic** shows it as
*Critique counts for N % of the aesthetic score* and, for RAW files,
*RAW potential counts for N % of the critique rating* (step 5). The aesthetic score used
for ranking, sorting, auto-pick and the **Aesthetic** filter is built in
steps: the general score, blended with **Your taste** (:ref:`features-ai-taste`),
then blended with the critique score. Photos without a critique are not
affected. Critique scores count only while critiques are on. The library
filter **Critique score** (Quality section) uses it directly and is
independent of the **Aesthetic** filter. See
:doc:`/concepts/scores`.

.. _features-ai-search:

Text search
-----------

With both CLIP encoders downloaded, type a description in the **search
box** above the timeline (or press **/**) and press **Enter**: *dog on a
beach*, *red flowers*, *church interior*, *sunset over the sea*. The
description is turned into an embedding in the same space as the photos',
and the matching photos replace the timeline, **best match first**, under
*Matching "…"*. The search appears as a chip with the other filters and
combines with them (for example only picks, or one day); remove the chip,
clear the box or press **Esc** in it to return to the timeline. Until then the
sort menu says **Best match first** and cannot be changed; your own order
comes back with the timeline. The search does not look at file names.

Photos are ranked by how close their embedding is to the description's,
and clearly unrelated photos are left out. On a sample of 150 photos,
queries such as *a bird*, *flowers* or *a church interior* returned only
fitting photos in their top five (:repo:`spikes/search/results.md`).
Descriptions work best in English. Photos are found once background
analysis has computed their embeddings.

Text search also needs the image encoder; without either model the search
box says which one to download.

.. _features-ai-faces:

Faces and closed eyes
---------------------

With the face models downloaded, background analysis finds the faces in
every photo and judges each one:

- **Faces, not muzzles.** A detection is kept as a face when the face mesh
  confirms it (presence logit at least 6) or the detector is very sure of
  it (score at least 0.9); faces too small for the mesh (under 40 pixels)
  are kept as found. Animal faces that the detector takes for faces fail
  both, so they neither make a photo a person photo nor join people. A
  real face the mesh cannot place (a strong profile, sunglasses, a mask) and
  that the detector is less sure of may be dropped too; the pose model
  still finds the person.
- **Closed eyes.** The face mesh places landmarks on the eyelids; the
  *eye aspect ratio* (the lids' opening relative to the eye's width) is
  about 0.3 for open eyes and falls under 0.17 when they close. Eyes are
  judged only on faces at least 40 pixels tall in the 1024-pixel analysis
  image, and only when the face mesh is confident it sees a face; otherwise
  they are left undecided rather than guessed.
- **Face sharpness.** The technical sharpness measure
  (:doc:`/reference/quality-scores`) applied to the face alone, so a photo
  whose background is sharp but whose face is soft is caught.

- **Who is who.** SFace turns each aligned face into a 128-number
  signature, stored with the face (analyzer ``faces`` version 4, which also fixed the
  head yaw and drops animal faces; faces are re-analyzed once after the
  update, and people are regrouped as it goes, so they fill in again while
  the re-analysis runs, and the face models are one download
  of 44 MB). Series use it to keep two people apart
  (:ref:`features-series-hierarchy`). Signatures never leave the device
  and are not shown. Only faces at least 40 pixels tall get one.
- **People.** After analysis, faces are also grouped into people across
  the whole library, in the background. Good views of a face (large,
  frontal, clearly found) start and shape a person; other faces only join
  one they clearly resemble. A person is listed once they are in at least
  two photos. People are unnamed for now and are called **Person N**; a
  regroup after an update of the face models can renumber them. Browse
  them in the filter panel (:doc:`library`, Filters) and the loupe.

The loupe lists the faces, how many have closed eyes and how sharp the
sharpest face is. Up to eight faces per photo are examined, largest first.
The test photos (two with closed eyes, two with open eyes, from Wikimedia
Commons) are all judged correctly
(:repo:`crates/infra/tests/fixtures/faces/SOURCES.md`). Squinting, deep
shadows and sunglasses can still fool it.

.. _features-ai-library:

AI in the library
-----------------

- **Tiles** of photos where someone important has closed eyes show an
  **Eyes closed** badge.
- **Filters** (Quality section): a minimum **Aesthetic** score, a minimum
  **Critique score** (photos without a critique never match), **Hide
  closed eyes**, and **People**: *With* (any face found, even a small one
  in the background), *Without* (no face found, or not analyzed by the
  face models yet), or how many faces were found: *1*, *2–3* or *4+*.
- **Best quality first** sorts by the combined score
  (:ref:`features-series-score`).
- The loupe's **Why this score** list says, in words, what raised or
  lowered the photo's score: its place in its series and why the best
  photo won (open eyes, sharper, looks better), closed eyes, a soft or
  sharp face, blur, exposure problems, noise and the aesthetic score. Only
  notable values are listed.
