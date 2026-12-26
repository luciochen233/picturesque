import {
  expect,
  test,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { call, importFiles } from "./helpers";

type SeriesView = {
  photo_ids: number[];
  best_photo_id: number | null;
  ranking: { photo_id: number; score: number | null }[];
};

/** A large JPEG drawn in the browser, so zoomed panes can scroll. */
async function bigJpeg(page: Page, hue: number): Promise<Buffer> {
  const data = await page.evaluate((hue) => {
    const canvas = document.createElement("canvas");
    canvas.width = 3000;
    canvas.height = 2000;
    const ctx = canvas.getContext("2d")!;
    const g = ctx.createLinearGradient(0, 0, 3000, 2000);
    g.addColorStop(0, `hsl(${hue} 60% 30%)`);
    g.addColorStop(1, `hsl(${hue + 40} 60% 70%)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 3000, 2000);
    ctx.fillStyle = "#fff";
    for (let x = 0; x < 3000; x += 150)
      for (let y = 0; y < 2000; y += 150) ctx.fillRect(x, y, 40, 40);
    return canvas.toDataURL("image/jpeg", 0.8).split(",")[1]!;
  }, hue);
  return Buffer.from(data, "base64");
}

/** Imports a burst of `count` large photos taken on `day`; returns their ids
 * in capture order once they are a series with scores. */
async function burst(
  page: Page,
  request: APIRequestContext,
  day: string,
  hue: number,
  count: number,
): Promise<number[]> {
  await page.goto("/");
  const files: Parameters<typeof importFiles>[1] = {};
  for (let k = 0; k < count; k++)
    files[`compare-${day}/${k}.JPG`] = {
      bytes: await bigJpeg(page, hue + k),
      time: new Date(`${day}T08:00:0${k}`),
    };
  await importFiles(request, files);
  const ids = (
    await call<{ photos: { id: number }[] }>(request, "query_photos", {
      from: day,
      to: day,
      sort: "captured_asc",
    })
  ).photos.map((p) => p.id);
  expect(ids).toHaveLength(count);
  await expect
    .poll(
      async () =>
        (await series(request, ids[0]!)).ranking.filter((r) => r.score !== null)
          .length,
      { timeout: 60_000 },
    )
    .toBe(count);
  return ids;
}

const series = (request: APIRequestContext, photo_id: number) =>
  call<SeriesView>(request, "photo_series", { photo_id });

/** Shows only the photos of `day` in the grid. */
async function showDay(page: Page, day: string): Promise<Locator> {
  await page.reload();
  await page.getByTestId("filter-from").fill(day);
  await page.getByTestId("filter-to").fill(day);
  return page.getByTestId("timeline");
}

/** The point of its photo (0–1) in the middle of every pane. */
function centres(view: Locator): Promise<number[][]> {
  return view.getByTestId("compare-pane").evaluateAll((panes) =>
    panes.map((pane) => {
      const box = pane
        .querySelector("[data-testid=compare-zoomed]")!
        .getBoundingClientRect();
      const img = pane
        .querySelector("[data-testid=compare-frame][data-shown=true] .preview")!
        .getBoundingClientRect();
      return [
        (box.left + box.width / 2 - img.left) / img.width,
        (box.top + box.height / 2 - img.top) / img.height,
      ].map((v) => Math.round(v * 200) / 200);
    }),
  );
}

test("compares a series against the pick with the keyboard", async ({
  page,
  request,
}) => {
  const DAY = "2005-07-07";
  const ids = await burst(page, request, DAY, 200, 4);
  const best = (await series(request, ids[0]!)).best_photo_id!;
  const others = ids.filter((id) => id !== best);

  const timeline = await showDay(page, DAY);
  await timeline.locator(`[data-photo-id="${others[1]}"]`).first().click();
  await page.keyboard.press("c");
  const view = page.getByTestId("compare");
  await expect(view).toBeVisible();

  // The best photo is pinned on the left, the opened one is the candidate.
  const panes = view.getByTestId("compare-pane");
  const pick = view.locator('[data-testid="compare-pane"][data-role="pick"]');
  const candidate = view.locator(
    '[data-testid="compare-pane"][data-role="candidate"]',
  );
  const shows = (pane: Locator, id: number) =>
    expect(pane).toHaveAttribute("data-photo-id", String(id));
  await expect(panes).toHaveCount(2);
  await shows(pick, best);
  await shows(candidate, others[1]!);
  await expect(pick).toContainText("Your pick");
  await expect(candidate).toHaveAttribute("data-active", "true");
  await expect(view.getByTestId("compare-position")).toHaveText("2 / 3");
  await expect(view.getByTestId("compare-strip-photo")).toHaveCount(4);
  await page.screenshot({ path: test.info().outputPath("compare-duel.png") });

  // Arrows, the filmstrip and a trackpad swipe change only the candidate.
  await page.keyboard.press("ArrowLeft");
  await shows(candidate, others[0]!);
  // Before the first comes the last, and the other way round.
  await page.keyboard.press("ArrowLeft");
  await shows(candidate, others[2]!);
  await page.keyboard.press("ArrowRight");
  await shows(candidate, others[0]!);
  await view
    .getByTestId("compare-strip")
    .locator(`[data-photo-id="${others[2]}"]`)
    .click();
  await shows(candidate, others[2]!);
  await page.keyboard.press("Home");
  await shows(candidate, others[0]!);
  await candidate.getByTestId("compare-fitted").hover();
  await page.mouse.wheel(60, 0);
  await shows(candidate, others[1]!);
  await shows(pick, best);

  // Decisions are about the candidate, or the pick once it is clicked.
  await page.keyboard.press("x");
  await page.keyboard.press("3");
  await expect(candidate).toContainText("Rejected");
  await expect(candidate.getByLabel("3 stars")).toBeVisible();
  await pick.getByTestId("compare-fitted").click();
  await expect(pick).toHaveAttribute("data-active", "true");
  await page.keyboard.press("p");
  await expect(pick).toContainText("Picked");

  // Four up shows the pick and three candidates.
  await page.keyboard.press("l");
  await expect(panes).toHaveCount(4);
  await page.screenshot({ path: test.info().outputPath("compare-4up.png") });
  await page.keyboard.press("l");
  await expect(panes).toHaveCount(2);

  // Zoom and pan are shared, and stay while the candidate changes.
  await page.keyboard.press("z");
  await expect(view.getByTestId("compare-zoomed")).toHaveCount(2);
  await expect(
    view.locator('[data-testid="compare-full"][data-ready="true"]'),
  ).toHaveCount(2);
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowDown");
  await expect
    .poll(() => centres(view))
    .toEqual([
      [0.6, 0.6],
      [0.6, 0.6],
    ]);
  const box = (await pick.getByTestId("compare-zoomed").boundingBox())!;
  await page.mouse.move(box.x + 200, box.y + 150);
  await page.mouse.down();
  await page.mouse.move(box.x + 50, box.y + 100, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(() => centres(view))
    .toEqual([
      [0.65, 0.625],
      [0.65, 0.625],
    ]);
  await page.keyboard.press("ArrowRight");
  await shows(candidate, others[2]!);
  expect(await centres(view)).toEqual([
    [0.65, 0.625],
    [0.65, 0.625],
  ]);
  await page.screenshot({ path: test.info().outputPath("compare-zoomed.png") });

  // Enter makes the candidate the pick, and the best of the series.
  await page.keyboard.press("Enter");
  await shows(pick, others[2]!);
  await expect(pick.getByTestId("compare-best")).toBeVisible();
  await expect
    .poll(async () => (await series(request, ids[0]!)).best_photo_id)
    .toBe(others[2]);

  // Esc leaves zoom, then compare; the decisions show in the grid.
  await page.keyboard.press("Escape");
  await expect(view.getByTestId("compare-zoomed")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(view).toHaveCount(0);
  const rejected = timeline
    .locator(`[data-photo-id="${others[1]}"]`)
    .locator(".badge.reject");
  await expect(rejected).toBeVisible();
  // Undo works from the grid for changes made in compare: pick, rating, flag.
  for (let k = 0; k < 3; k++) await page.keyboard.press("Control+z");
  await expect(rejected).toHaveCount(0);
  await call(request, "choose_best", { photo_id: others[2], best: false });
});

test("flips through the candidates without showing a half-loaded one", async ({
  page,
  request,
}) => {
  const DAY = "2005-07-09";
  const ids = await burst(page, request, DAY, 230, 5);
  const timeline = await showDay(page, DAY);
  await timeline.locator(`[data-photo-id="${ids[0]}"]`).first().click();
  await page.keyboard.press("c");
  const view = page.getByTestId("compare");
  const pick = await view
    .locator('[data-role="pick"][data-testid="compare-pane"]')
    .getAttribute("data-photo-id");

  await expect(
    view.locator('[data-role="candidate"] [data-shown="true"]'),
  ).toHaveAttribute("data-ready", "true");
  // Space plays, also with the focus on a button.
  await view.getByTestId("compare-home").focus();
  await page.keyboard.press("Space");
  await expect(view.getByTestId("compare-flip")).toHaveText(/Stop/);

  // Records what is on top of the candidate pane in every frame painted.
  const seen = await page.evaluate(async () => {
    const frames: { id: string; ready: boolean }[] = [];
    const end = performance.now() + 4000;
    while (performance.now() < end) {
      await new Promise(requestAnimationFrame);
      const top = document.querySelectorAll<HTMLElement>(
        '[data-testid="compare-pane"][data-role="candidate"] [data-testid="compare-frame"][data-shown="true"]',
      );
      frames.push({
        id: [...top].map((f) => f.dataset.photoId).join("+"),
        ready: [...top].every((f) => f.dataset.ready === "true"),
      });
    }
    return frames;
  });
  expect(seen.every((f) => f.ready)).toBe(true);
  const candidates = ids.map(String).filter((id) => id !== pick);
  expect([...new Set(seen.map((f) => f.id))].sort()).toEqual(candidates.sort());
  await expect(
    view.locator('[data-role="pick"][data-testid="compare-pane"]'),
  ).toHaveAttribute("data-photo-id", pick!);

  // Space stops on the photo shown; an arrow stops and steps.
  await page.keyboard.press("Space");
  await expect(view.getByTestId("compare-flip")).toHaveText(/Flip through/);
  const position = view.getByTestId("compare-position");
  const stopped = await position.textContent();
  await page.waitForTimeout(500);
  await expect(position).toHaveText(stopped!);

  // The Home button leads back to the grid.
  await view.getByTestId("compare-home").click();
  await expect(view).toHaveCount(0);
  await expect(timeline).toBeVisible();
});

test("changes between the preview and both compare views", async ({
  page,
  request,
}) => {
  const DAY = "2005-07-10";
  const ids = await burst(page, request, DAY, 260, 5);
  const best = (await series(request, ids[0]!)).best_photo_id!;
  const others = ids.filter((id) => id !== best);
  const timeline = await showDay(page, DAY);
  await timeline.locator(`[data-photo-id="${best}"]`).first().click();

  const loupe = page.getByTestId("loupe");
  const compare = page.getByTestId("compare");
  const classic = page.getByTestId("classic");
  await page.keyboard.press("v");
  await expect(loupe).toBeVisible();
  await expect(page.getByTestId("view-compare")).toBeEnabled();
  await page.screenshot({ path: test.info().outputPath("view-preview.png") });

  await page.keyboard.press("c");
  await expect(compare).toBeVisible();
  await expect(loupe).toHaveCount(0);
  await page.keyboard.press("End");
  const candidate = compare.locator(
    '[data-testid="compare-pane"][data-role="candidate"]',
  );
  await expect(candidate).toHaveAttribute(
    "data-photo-id",
    String(others.at(-1)),
  );
  await page.screenshot({ path: test.info().outputPath("view-compare.png") });

  // V shows the candidate in the preview, and C comes back to it.
  await page.keyboard.press("v");
  await expect(compare).toHaveCount(0);
  const image = page.getByTestId("loupe-image");
  const src = new RegExp(`/preview/${others.at(-1)}$`);
  await expect(image).toHaveAttribute("src", src);
  await page.keyboard.press("c");
  await expect(candidate).toHaveAttribute(
    "data-photo-id",
    String(others.at(-1)),
  );

  // The original view, with four equal photos, from the switch.
  await compare.getByTestId("view-classic").click();
  await expect(classic).toBeVisible();
  await expect(compare).toHaveCount(0);
  await expect(classic.getByTestId("classic-pane")).toHaveCount(4);
  await expect(
    classic.locator('[data-testid="classic-pane"][data-active="true"]'),
  ).toHaveAttribute("data-photo-id", String(others.at(-1)));
  await page.screenshot({ path: test.info().outputPath("view-classic.png") });
  // The page behind is as dark: macOS colours the title bar like it.
  const behind = () =>
    page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(await behind()).toBe("rgb(13, 13, 12)");
  await page.keyboard.press("c");
  await expect(candidate).toHaveAttribute(
    "data-photo-id",
    String(others.at(-1)),
  );
  await page.keyboard.press("Shift+C");
  await expect(classic).toBeVisible();
  await classic.getByTestId("view-preview").click();
  await expect(image).toHaveAttribute("src", src);
  await page.keyboard.press("Escape");
  await expect(loupe).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await behind()).not.toBe("rgb(13, 13, 12)");
});

test("keeps series stacked on the way to Compare and back", async ({
  page,
  request,
}) => {
  const [FIRST, SECOND] = ["2005-07-11", "2005-07-12"];
  const older = await burst(page, request, FIRST, 290, 4);
  const newer = await burst(page, request, SECOND, 320, 4);
  const bestOf = async (ids: number[]) =>
    (await series(request, ids[0]!)).best_photo_id!;
  const [top, next] = [await bestOf(newer), await bestOf(older)];
  const timeline = await showDay(page, FIRST);
  await page.getByTestId("filter-to").fill(SECOND);
  await page.getByTestId("toggle-stack").click();
  const tiles = timeline.locator("button.tile[data-photo-id]");
  const shown = () =>
    tiles.evaluateAll((all) =>
      all.map((e) => Number((e as HTMLElement).dataset.photoId)),
    );
  await expect.poll(shown).toEqual([top, next]);

  const image = page.getByTestId("loupe-image");
  const showing = (id: number) =>
    expect(image).toHaveAttribute("src", new RegExp(`/preview/${id}$`));
  const position = page.getByTestId("loupe-position");
  const candidate = page.locator(
    '[data-testid="compare-pane"][data-role="candidate"]',
  );
  const others = newer.filter((id) => id !== top);
  await timeline.locator(`[data-photo-id="${top}"]`).first().click();
  await page.keyboard.press("Space");
  await showing(top);
  await page.keyboard.press("ArrowRight");
  await showing(next);
  await page.keyboard.press("ArrowLeft");
  await showing(top);

  for (const view of ["c", "Shift+C"]) {
    await page.keyboard.press("c");
    await expect(candidate).toBeVisible();
    await page.keyboard.press("End");
    await expect(candidate).toHaveAttribute(
      "data-photo-id",
      String(others.at(-1)),
    );
    if (view !== "c") {
      await page.keyboard.press(view);
      await expect(page.getByTestId("classic")).toBeVisible();
    }
    await page.keyboard.press("v");
    await showing(top);
    await expect(position).toHaveText("1 / 2");
    expect(await shown()).toEqual([top, next]);
    await page.keyboard.press("ArrowRight");
    await showing(next);
    await page.keyboard.press("ArrowLeft");
    await showing(top);
  }

  // A new pick is on top of the stack, which stays in its place.
  await page.keyboard.press("c");
  await expect(candidate).toBeVisible();
  await page.keyboard.press("Home");
  await expect(candidate).toHaveAttribute("data-photo-id", String(others[0]));
  await page.keyboard.press("Enter");
  await page.keyboard.press("v");
  await showing(others[0]!);
  await expect(position).toHaveText("1 / 2");
  await expect.poll(shown).toEqual([others[0], next]);
  await page.keyboard.press("ArrowRight");
  await showing(next);
  await page.keyboard.press("Escape");
  await expect.poll(shown).toEqual([others[0], next]);
  await page.getByTestId("toggle-stack").click();
});

test("compares the selected photos", async ({ page, request }) => {
  const DAY = "2005-07-08";
  await page.goto("/");
  const at = (s: number) => new Date(`${DAY}T08:00:0${s}`);
  await importFiles(request, {
    "compare-selected/a.JPG": { bytes: await bigJpeg(page, 210), time: at(0) },
    "compare-selected/b.JPG": { bytes: await bigJpeg(page, 211), time: at(1) },
    "compare-selected/c.JPG": { bytes: await bigJpeg(page, 212), time: at(2) },
  });
  const timeline = await showDay(page, DAY);
  const tiles = timeline.locator("button.tile");
  await expect(tiles).toHaveCount(3);
  await tiles.nth(0).click();
  await tiles.nth(1).click({ modifiers: ["ControlOrMeta"] });
  await expect(
    timeline.locator('button.tile[aria-pressed="true"]'),
  ).toHaveCount(2);
  await page.keyboard.press("c");
  await expect(page.getByTestId("compare-pane")).toHaveCount(2);
  await expect(page.getByTestId("compare-position")).toHaveText("1 / 1");
  // The preview leads back to the selection, not to the whole series.
  await page.keyboard.press("v");
  await expect(page.getByTestId("loupe")).toBeVisible();
  await page.keyboard.press("c");
  await expect(page.getByTestId("compare-position")).toHaveText("1 / 1");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("compare")).toHaveCount(0);
});
