import { expect, test } from "@playwright/test";
import { jpeg } from "./fixtures";
import { call, importFiles } from "./helpers";

type SeriesView = {
  photo_id: number;
  series_id: number | null;
  photo_ids: number[];
  edit: "split" | "join" | null;
  pose_edit: "split" | "join" | null;
  best_photo_id: number | null;
  best_chosen: boolean;
  ranking: { photo_id: number; score: number | null }[];
};
type Page = {
  photos: { id: number; series_id: number | null; best_in_series: boolean }[];
};

test("groups a burst into a series that can be split and rejoined", async ({
  request,
}) => {
  const at = (s: number) => new Date(`2003-05-05T10:00:0${s}`);
  // Identical pixels shot a second apart: one series. A shot an hour
  // later stays alone.
  await importFiles(request, {
    "series/a.JPG": { bytes: jpeg(9201), time: at(0) },
    "series/b.JPG": { bytes: jpeg(9202), time: at(1) },
    "series/c.JPG": { bytes: jpeg(9203), time: at(2) },
    "series/d.JPG": {
      bytes: jpeg(9204),
      time: new Date("2003-05-05T11:00:00"),
    },
  });
  const page = await call<Page>(request, "query_photos", {
    from: "2003-05-05",
    to: "2003-05-05",
    sort: "captured_asc",
  });
  const [a, b, c, d] = page.photos.map((p) => p.id);

  await expect
    .poll(
      async () =>
        (await call<SeriesView>(request, "photo_series", { photo_id: a }))
          .photo_ids,
      { timeout: 60_000 },
    )
    .toEqual([a, b, c]);
  const alone = await call<SeriesView>(request, "photo_series", {
    photo_id: d,
  });
  expect(alone.series_id).toBeNull();

  // Identical photos tie on score; the earliest wins until the user
  // chooses another.
  await expect
    .poll(
      async () =>
        (
          await call<SeriesView>(request, "photo_series", { photo_id: a })
        ).ranking.every((r) => r.score !== null),
      { timeout: 60_000 },
    )
    .toBe(true);
  const first = await call<SeriesView>(request, "photo_series", {
    photo_id: a,
  });
  expect(first.ranking.map((r) => r.photo_id)).toEqual([a, b, c]);
  expect(first.best_photo_id).toBe(a);
  const chosen = await call<SeriesView>(request, "choose_best", {
    photo_id: c,
    best: true,
  });
  expect(chosen.best_photo_id).toBe(c);
  expect(chosen.best_chosen).toBe(true);
  const marked = await call<Page>(request, "query_photos", {
    from: "2003-05-05",
    to: "2003-05-05",
    sort: "captured_asc",
  });
  expect(marked.photos.map((p) => p.best_in_series)).toEqual([
    false,
    false,
    true,
    false,
  ]);
  await call(request, "choose_best", { photo_id: c, best: false });

  const split = await call<SeriesView>(request, "edit_series", {
    photo_id: c,
    edit: "split",
  });
  expect(split).toMatchObject({
    photo_id: c,
    series_id: null,
    photo_ids: [],
    edit: "split",
  });

  const joined = await call<SeriesView>(request, "edit_series", {
    photo_id: d,
    edit: "join",
  });
  expect(joined.photo_ids).toEqual([c, d]);

  await call(request, "edit_series", { photo_id: c, edit: null });
  await call(request, "edit_series", { photo_id: d, edit: null });
  const again = await call<SeriesView>(request, "photo_series", {
    photo_id: b,
  });
  expect(again.photo_ids).toEqual([a, b, c]);
});

test("series thresholds are adjustable in settings", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Settings" })
    .click();

  // The thresholds belong to grouping by a fixed pause.
  await page.getByTestId("series-grouping").selectOption("pause");
  await page.getByTestId("series-max-gap").fill("45");
  await page.getByTestId("series-gps-jump").fill("300");
  await page.getByTestId("series-pose-deg").fill("20");
  await page.getByTestId("series-view-deg").fill("25");
  await page.getByTestId("save-settings").click();
  await expect(page.getByTestId("save-settings")).toBeDisabled();
  await page.reload();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Settings" })
    .click();
  await expect(page.getByTestId("series-max-gap")).toHaveValue("45");
  await expect(page.getByTestId("series-gps-jump")).toHaveValue("300");
  await expect(page.getByTestId("series-pose-deg")).toHaveValue("20");
  await expect(page.getByTestId("series-view-deg")).toHaveValue("25");

  // Restore the default for other tests.
  await page.getByTestId("series-max-gap").fill("30");
  await page.getByTestId("series-gps-jump").fill("200");
  await page.getByTestId("series-pose-deg").fill("25");
  await page.getByTestId("series-view-deg").fill("30");
  await page.getByTestId("series-grouping").selectOption("smart");
  await page.getByTestId("save-settings").click();
  await expect(page.getByTestId("save-settings")).toBeDisabled();
});

test("puts series on cards, marks the best photo and stacks series", async ({
  page,
  request,
}) => {
  const DAY = "2004-06-06";
  const at = (s: number) => new Date(`${DAY}T09:00:0${s}`);
  await importFiles(request, {
    "frames/a.JPG": { bytes: jpeg(9301), time: at(0) },
    "frames/b.JPG": { bytes: jpeg(9302), time: at(1) },
    "frames/c.JPG": { bytes: jpeg(9303), time: at(2) },
    "frames/d.JPG": { bytes: jpeg(9304), time: new Date(`${DAY}T12:00:00`) },
  });
  const query = { from: DAY, to: DAY, sort: "captured_asc" };
  const ids = (await call<Page>(request, "query_photos", query)).photos.map(
    (p) => p.id,
  );
  const [a, b] = ids;
  await expect
    .poll(
      async () =>
        (await call<SeriesView>(request, "photo_series", { photo_id: a }))
          .ranking.length,
      { timeout: 60_000 },
    )
    .toBe(3);

  await page.goto("/");
  await page.getByTestId("filter-from").fill(DAY);
  await page.getByTestId("filter-to").fill(DAY);
  const timeline = page.getByTestId("timeline");
  const tiles = timeline.locator("button.tile");
  await expect(tiles).toHaveCount(4);
  await expect(timeline.getByTestId("series-card")).toHaveCount(1);
  await expect(timeline.getByTestId("group-title")).toHaveText(
    /Series · 3 photos/,
  );
  // How likely the photos belong together, in words too.
  await expect(timeline.getByTestId("group-likeliness")).toHaveText(
    /\d+% (Very likely|Likely|Unsure)/,
  );
  await expect(timeline.getByTestId("best-mark")).toHaveCount(1);
  // The photo taken hours later is below the card, not on it.
  const card = (await timeline.getByTestId("series-card").boundingBox())!;
  const boxes = await Promise.all(
    ids.map(async (id) =>
      timeline.locator(`[data-photo-id="${id}"]`).boundingBox(),
    ),
  );
  for (const [i, box] of boxes.entries()) {
    const inside =
      box!.y >= card.y && box!.y + box!.height <= card.y + card.height;
    expect(inside, `photo ${i}`).toBe(i < 3);
  }
  await page.screenshot({ path: test.info().outputPath("series-cards.png") });

  // `b` makes the focused photo the best of its series.
  await timeline.locator(`[data-photo-id="${b}"]`).click();
  await page.keyboard.press("b");
  await expect(
    timeline.locator(`[data-photo-id="${b}"]`).getByTestId("best-mark"),
  ).toBeVisible();
  await expect(timeline.getByTestId("best-mark")).toHaveCount(1);

  // Stacked, the series shows only its best photo until expanded.
  await page.getByTestId("toggle-stack").click();
  await expect(tiles).toHaveCount(2);
  await expect(timeline.locator(`[data-photo-id="${b}"]`)).toBeVisible();
  const stack = timeline.getByTestId("stack-toggle");
  await expect(stack).toHaveText("3");
  await expect(stack).toHaveAccessibleName("Show all 3 photos of this series");
  await page.screenshot({ path: test.info().outputPath("series-stacked.png") });
  await stack.click();
  await expect(tiles).toHaveCount(4);
  await expect(timeline.getByTestId("group-title")).toHaveText(
    /Series · 3 photos/,
  );
  await expect(stack).toHaveAttribute("aria-expanded", "true");
  await stack.click();
  await expect(tiles).toHaveCount(2);

  await page.getByTestId("toggle-stack").click();
  await expect(tiles).toHaveCount(4);
  await call(request, "choose_best", { photo_id: b, best: false });
});

test("S and J correct series from the grid", async ({ page, request }) => {
  const DAY = "2006-08-08";
  const at = (s: number) => new Date(`${DAY}T07:00:0${s}`);
  await importFiles(request, {
    "fix/a.JPG": { bytes: jpeg(9401), time: at(0) },
    "fix/b.JPG": { bytes: jpeg(9402), time: at(1) },
    "fix/c.JPG": { bytes: jpeg(9403), time: at(2) },
  });
  const [a, b] = (
    await call<Page>(request, "query_photos", {
      from: DAY,
      to: DAY,
      sort: "captured_asc",
    })
  ).photos.map((p) => p.id);
  const series = (id: number | undefined) =>
    call<SeriesView>(request, "photo_series", { photo_id: id });
  await expect
    .poll(async () => (await series(a)).photo_ids.length, { timeout: 60_000 })
    .toBe(3);

  await page.goto("/");
  await page.getByTestId("filter-from").fill(DAY);
  await page.getByTestId("filter-to").fill(DAY);
  const timeline = page.getByTestId("timeline");
  const card = timeline.getByTestId("series-card");
  await expect(card).toHaveCount(1);
  await timeline.locator(`[data-photo-id="${b}"]`).click();

  // S splits before the photo (a is left alone); again undoes it.
  await page.keyboard.press("s");
  await expect.poll(async () => (await series(a)).series_id).toBeNull();
  await expect(card).toHaveCount(1);
  await page.keyboard.press("s");
  await expect.poll(async () => (await series(a)).photo_ids.length).toBe(3);

  // J records a join, again removes it.
  await page.keyboard.press("j");
  await expect.poll(async () => (await series(b)).edit).toBe("join");
  await page.keyboard.press("j");
  await expect.poll(async () => (await series(b)).edit).toBeNull();

  // Shift+S works on poses, which scenes do not have.
  await page.keyboard.press("Shift+S");
  await expect(page.getByRole("alert")).toContainText("people or animals");
  expect((await series(b)).pose_edit).toBeNull();
});

test("merges and splits series in the grid, and undoes it", async ({
  page,
  request,
}) => {
  const DAY = "2007-11-11";
  const at = (time: string) => new Date(`${DAY}T${time}`);
  // Two bursts an hour apart.
  await importFiles(request, {
    "regroup/a.JPG": { bytes: jpeg(9551), time: at("08:00:00") },
    "regroup/b.JPG": { bytes: jpeg(9552), time: at("08:00:01") },
    "regroup/c.JPG": { bytes: jpeg(9553), time: at("09:00:00") },
    "regroup/d.JPG": { bytes: jpeg(9554), time: at("09:00:01") },
  });
  const day = { from: DAY, to: DAY, sort: "captured_asc" };
  const photos = async () =>
    (await call<Page>(request, "query_photos", day)).photos;
  const [a, b, c, d] = (await photos()).map((p) => p.id);
  const series = async () => (await photos()).map((p) => p.series_id);
  await expect.poll(series, { timeout: 60_000 }).toEqual([a, a, c, c]);

  await page.goto("/");
  await page.getByTestId("sort").selectOption("captured_asc");
  await page.getByTestId("filter-from").fill(DAY);
  await page.getByTestId("filter-to").fill(DAY);
  const timeline = page.getByTestId("timeline");
  const titles = timeline.getByTestId("group-title");
  const notice = page.getByTestId("regroup-notice");
  await expect(titles).toHaveCount(2);

  // Select both series by their headers and merge them.
  await titles.nth(0).click();
  await expect(page.getByTestId("selection-count")).toHaveText("2 selected");
  await titles.nth(1).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.getByTestId("selection-count")).toHaveText("4 selected");
  await expect(page.getByTestId("merge-series")).toBeVisible();
  await page.keyboard.press("m");
  await expect(titles).toHaveText([/Series · 4 photos/]);
  await expect(timeline.getByTestId("group-edited")).toBeVisible();
  await expect(notice).toBeVisible();
  expect(await series()).toEqual([a, a, a, a]);

  // Undo and redo cover it.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(titles).toHaveCount(2);
  expect(await series()).toEqual([a, a, c, c]);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(titles).toHaveCount(1);

  // The context menu splits before a photo; the web view's stays away.
  await timeline.locator(`[data-photo-id="${b}"]`).click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("series-menu.png") });
  await page.getByTestId("menu-split-before").click();
  await expect(titles).toHaveText([/Series · 3 photos/]);
  await expect(notice).toContainText("on its own");
  expect(await series()).toEqual([null, b, b, b]);
  await page.getByTestId("regroup-undo").click();
  await expect(titles).toHaveText([/Series · 4 photos/]);

  // Split in two from the header selects the first half.
  await timeline.getByTestId("group-split").click();
  await expect(timeline.getByTestId("series-card")).not.toHaveCount(0);
  await expect(notice).toBeVisible();
  await expect
    .poll(async () => new Set(await series()).size)
    .toBeGreaterThan(1);

  // Back to the automatic grouping, for other tests.
  await call(request, "reset_series", { photo_id: a });
  await call(request, "reset_series", { photo_id: d });
  expect(await series()).toEqual([a, a, c, c]);
  await page.getByTestId("sort").selectOption("captured_desc");
});

test("shows every photo of a stacked series from the loupe", async ({
  page,
  request,
}) => {
  const DAY = "2007-12-12";
  const names = [0, 1, 2, 3];
  await importFiles(
    request,
    Object.fromEntries(
      names.map((i) => [
        `ribbon-stack/${i}.JPG`,
        { bytes: jpeg(9561 + i), time: new Date(`${DAY}T08:00:0${i}`) },
      ]),
    ),
  );
  const day = { from: DAY, to: DAY, sort: "captured_asc" };
  const ids = (await call<Page>(request, "query_photos", day)).photos.map(
    (p) => p.id,
  );
  await expect
    .poll(
      async () =>
        (await call<SeriesView>(request, "photo_series", { photo_id: ids[0] }))
          .photo_ids.length,
      { timeout: 60_000 },
    )
    .toBe(4);

  await page.goto("/");
  await page.getByTestId("filter-from").fill(DAY);
  await page.getByTestId("filter-to").fill(DAY);
  await page.getByTestId("toggle-stack").click();
  const tiles = page.getByTestId("timeline").locator("button.tile");
  await expect(tiles).toHaveCount(1);
  await tiles.first().dblclick();
  const frames = page.getByTestId("series-ribbon-frame");
  await expect(frames).toHaveCount(4);
  for (const i of names) {
    await expect(frames.nth(i)).toBeEnabled();
    await frames.nth(i).click();
    await expect(frames.nth(i)).toHaveAttribute("aria-current", "true");
    await expect(page.getByTestId("loupe-image")).toHaveAttribute(
      "src",
      new RegExp(`/preview/${ids[i]}$`),
    );
  }
  // The series is still one stack in the timeline.
  await expect(tiles).toHaveCount(1);
  await page.keyboard.press("Space");
  await expect(page.getByTestId("loupe")).toBeHidden();
  await expect(tiles).toHaveCount(1);
  await page.getByTestId("toggle-stack").click();
});

test("counts the series left to decide", async ({ page, request }) => {
  const at = (s: number) => new Date(`2003-06-06T10:00:0${s}`);
  // Two bursts an hour apart: two series.
  await importFiles(request, {
    "progress/a.JPG": { bytes: jpeg(9711), time: at(0) },
    "progress/b.JPG": { bytes: jpeg(9712), time: at(1) },
    "progress/c.JPG": {
      bytes: jpeg(9713),
      time: new Date("2003-06-06T11:00:00"),
    },
    "progress/d.JPG": {
      bytes: jpeg(9714),
      time: new Date("2003-06-06T11:00:01"),
    },
  });
  const day = { from: "2003-06-06", to: "2003-06-06" };
  type Facets = { series: number; series_undecided: number };
  const progress = async () => {
    const f = await call<Facets>(request, "photo_facets", {
      filter: day,
    });
    return [f.series, f.series_undecided];
  };
  await expect.poll(progress, { timeout: 60_000 }).toEqual([2, 2]);

  const photos = (
    await call<Page>(request, "query_photos", {
      ...day,
      sort: "captured_asc",
    })
  ).photos;
  // Deciding every photo of the first burst decides that series.
  await call(request, "set_decisions", {
    changes: [
      { photo_id: photos[0]!.id, flag: "pick" },
      { photo_id: photos[1]!.id, flag: "reject" },
    ],
  });
  expect(await progress()).toEqual([2, 1]);

  await page.goto("/");
  await expect(page.getByTestId("series-progress")).toHaveText(
    /^(\d+ of \d+ series left|All \d+ series decided)$/,
  );
});
