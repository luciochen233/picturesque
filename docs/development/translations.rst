Translating the interface
=========================

Interface text lives in typed message catalogs under
``ui/src/lib/i18n/``; the design is in
:doc:`ADR-0020 </architecture/decisions/0020-interface-translations>`.
English (``messages/en.ts``) is the source and defines every key.

Using messages in components
----------------------------

Plain text uses ``t()``:

.. code-block:: html

   <script lang="ts">
     // a path relative to the component, e.g. from src/lib/settings/
     import { t, T } from "../i18n";
   </script>

   <h2>{t("settings.series.title")}</h2>
   <p>{t("settings.taste.learned", { picks: 12, rejects: 8, percent: 91 })}</p>

A message with inline tags uses the ``T`` component:

.. code-block:: text

   <!-- "In the loupe, <kbd>R</kbd> switches to the other file." -->
   <T key="settings.pairsHint" />
   <T key="settings.inFolder" params={{ folder: path }} />

Keys
----

Name keys ``area.thing``, for example ``settings.series.title``. Add the
English text to ``messages/en.ts``; the ``MessageKey`` type then makes
``t()`` reject unknown keys at compile time.

Placeholders
------------

Write ``{name}`` in the message and pass ``{ name: value }``. The
parameters are checked against the English text at compile time: a
message with placeholders needs exactly those, a plural message needs
``count``, and a message without placeholders takes none.

Numbers are grouped for the current language (12,000 or 12.000), so pass
years, ids and port numbers as strings. A value is always text: tags in
it (a folder named ``<em>x</em>``) are shown as written.

Text that outlives one render
-----------------------------

Keep the key, not the text, in component state, and call ``t()`` where it
is shown: a notice stored as text stays in the old language after the
language changes.

.. code-block:: ts

   let notice = $state<"settings.saved" | null>(null);
   // ...
   notice = "settings.saved";          // not t("settings.saved")

Plurals
-------

A message that depends on a count is an object keyed by plural category,
selected by the ``count`` parameter:

.. code-block:: ts

   "settings.taste.picks": { one: "{count} pick", other: "{count} picks" },

A language provides the categories it needs (``one``, ``few``, ``many``,
``other``).

Inline tags
-----------

Messages may contain ``<strong>``, ``<em>``, ``<code>`` and ``<kbd>`` and
nothing else; render them with ``<T>``. HTML is not parsed.

What not to translate
---------------------

- File names and paths.
- Product names.

Where a sentence surrounds an input, it is split into a message before and
one after the input; keep that split in translations.

No hard-coded text
------------------

``ui/src/lib/i18n/hardcoded.test.ts`` scans every component and fails on
English written straight into the markup: text between tags and the
``title``, ``aria-label``, ``placeholder``, ``alt`` and ``label``
attributes. Text in ``{…}`` expressions and in ``<script>`` is not checked,
so keep messages out of script string literals too. Names that read the
same in every language (``RAW``, ``Ollama``) are listed in ``ALLOWED`` in
that test.

Texts of the backend
--------------------

The Rust backend writes its texts in English: errors, the log, why a photo
got its score, the advice in Insights, what a model is for. The interface
translates them where it shows them. Every such text goes through
``backendText()`` (errors do so in ``ApiError.from``):

.. code-block:: html

   <span>{backendText(model.purpose)}</span>

``backend/texts.ts`` lists the English texts as they stand in the Rust code,
with ``{name}`` for what is filled in there; ``backend/<code>.ts`` maps them
to a language. A value filled in may be such a text itself, and texts that
the backend puts together (``…; …``, ``name: …``, two sentences) are found
piece by piece. An unknown text stays English.

After changing or adding a visible text in Rust, update the list. A test
fails for a listed text that no longer stands in the Rust code.

Adding a language
-----------------

#. Create ``ui/src/lib/i18n/messages/<code>.ts`` exporting a ``Catalog``.
#. Create ``ui/src/lib/i18n/backend/<code>.ts`` exporting a
   ``BackendCatalog`` (optional).
#. Create ``crates/app/src/language/<code>.rs`` with what the backend writes
   itself: the language's name, the terms and tone the critic should use when
   it translates, and the tray's lines. List it in ``LANGUAGES`` in
   ``crates/app/src/language.rs``. Start from a copy of ``zh_hans.rs``; the
   compiler names what is missing.
#. Register the first two in ``LANGUAGES`` in ``languages.ts`` with the
   language's own
   name, for example ``"Українська"``. The code is a BCP 47 code; add the
   script where a language has several (``zh-Hans``). A system set to
   ``zh-CN`` or ``zh-SG`` finds it, one set to ``zh-TW`` does not.
#. Translate any subset of the texts; missing ones fall back to English.
   Once a language is complete, add it to ``COMPLETE`` in
   ``languages.test.ts``, and the tests keep it so.
#. Run ``npm run check -w ui``, ``npm test -w ui`` and ``cargo test -p
   picturesque-app``.
#. Read a dozen critiques in the language, and add the terms the model gets
   wrong to ``critiques`` in that file.
#. Open a pull request.

The project does not accept a Russian translation.

Simplified Chinese
------------------

Use these words, as in Lightroom and macOS, and address the user as 你:

.. list-table::
   :header-rows: 1

   * - English
     - 中文
   * - pick / picked / picks (the flag)
     - 留用 / 已留用 / 留用照片
   * - auto-pick, auto-picked
     - 自动留用
   * - reject / rejected / rejects (the flag)
     - 排除 / 已排除 / 已排除的照片
   * - undecided, unflagged, no flag
     - 未决定
   * - flag
     - 旗标
   * - select / selected / selection (ticked photos; NOT the same as picked!)
     - 选中 / 已选中 / 选中的照片
   * - keeper
     - 留用照片
   * - cull, culling
     - 选片
   * - series
     - 系列
   * - best of series
     - 系列最佳
   * - time group, gap
     - 时间组，间隔
   * - stack / stacked / unstack
     - 堆叠 / 已堆叠 / 取消堆叠
   * - split / merge
     - 拆分 / 合并
   * - loupe
     - 放大视图
   * - grid
     - 网格
   * - compare, side by side, flip
     - 比较，并排，翻看
   * - thumbnail, preview
     - 缩略图，预览
   * - Photos / Series / Calendar / Projects (views)
     - 照片 / 系列 / 日历 / 项目
   * - Library / Activity / Statistics / Insights / Settings (tabs)
     - 图库 / 活动 / 统计 / 洞察 / 设置
   * - critique (noun and verb), critic
     - 点评，AI 点评
   * - critique style, main style
     - 点评风格，主风格
   * - Professional / Amateur / Beginner / Backup-worthy
     - 专业 / 业余 / 新手 / 值得备份
   * - rubric
     - 点评标准
   * - rating (a critique's)
     - 评分
   * - star rating, stars
     - 星级，星
   * - score, quality
     - 得分，质量
   * - aesthetic / sharpness / exposure / noise
     - 美学 / 锐度 / 曝光 / 噪点
   * - strengths / flaws, weaknesses / tips, advice
     - 优点 / 不足 / 建议
   * - taste (the user's learned preference)
     - 个人品味
   * - background (of a task) / background (in a photo)
     - 后台 / 背景
   * - analyze, analysis, scan
     - 分析，分析，扫描
   * - library (photo collection), catalog (database)
     - 图库，目录
   * - import, import folder, watch a folder
     - 导入，导入文件夹，监视文件夹
   * - originals (source files)
     - 原始文件
   * - sidecar
     - 附属文件
   * - cull a folder in place
     - 就地选片
   * - export
     - 导出
   * - people, person, face
     - 人物，人物，人脸
   * - closed eyes / soft face, soft eyes
     - 闭眼 / 人脸不清晰，眼睛不清晰
   * - camera / lens / aperture / shutter speed / focal length
     - 相机 / 镜头 / 光圈 / 快门速度 / 焦距
   * - download / remove (a model)
     - 下载 / 移除
   * - undo / redo
     - 撤销 / 重做
   * - delete permanently
     - 永久删除
   * - color label
     - 颜色标签
   * - server (local AI server)
     - 服务器

A pick is 留用, a photo that is only selected 选中; never use one for the
other. Put a space between Chinese and Latin letters or digits, and use
full-width punctuation.
