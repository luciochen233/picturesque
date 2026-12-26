import { expect, test, type APIRequestContext } from "@playwright/test";
import { jpeg } from "./fixtures";
import { call, importFiles } from "./helpers";

const DAYS = ["2001-02-01", "2001-02-02", "2001-02-03", "2001-02-04"];
const PER_DAY = 60;

/** Imports PER_DAY tiny JPEGs for each day (dated by file time; no EXIF). */
async function importPhotos(request: APIRequestContext) {
  const files: Record<string, { bytes: Buffer; time: Date }> = {};
  DAYS.forEach((day, d) => {
    for (let i = 0; i < PER_DAY; i++) {
      files[`d${d}/IMG_${d}_${i}.JPG`] = {
        bytes: jpeg(1000 + d * PER_DAY + i),
        time: new Date(`${day}T12:00:${String(i % 60).padStart(2, "0")}`),
      };
    }
  });
  await importFiles(request, files);
}

test("shows the library as a virtualized timeline grouped by day", async ({
  page,
  request,
}) => {
  await importPhotos(request);
  const facets = await call<{ total: number }>(request, "photo_facets", null);

  await page.goto("/");

  await expect(page.getByTestId("library-count")).toHaveText(
    `${facets.total} photos`,
  );
  const headers = page.getByTestId("day-header");
  await expect(headers.first()).toBeVisible();
  // Thumbnails load from the dev server.
  const firstImage = page.locator("[data-photo-id] img").first();
  await expect
    .poll(() =>
      firstImage.evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBeGreaterThan(0);
  // Only rows near the viewport are in the DOM.
  expect(await page.locator("[data-photo-id]").count()).toBeLessThan(
    facets.total,
  );

  // Scrolling through the timeline a screen at a time shows every day.
  const timeline = page.getByTestId("timeline");
  const seen = new Map<string, string>();
  for (let i = 0; i < 200; i++) {
    for (const header of await headers.all()) {
      const day = await header.getAttribute("data-day");
      if (day) seen.set(day, (await header.textContent()) ?? "");
    }
    const atEnd = await timeline.evaluate((el) => {
      el.scrollTop += el.clientHeight;
      return el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
    });
    await page.waitForTimeout(50);
    if (atEnd && seen.has("2001-02-01")) break;
  }
  for (const day of DAYS) {
    expect(seen.get(day), day).toContain(`${PER_DAY} photos`);
  }
});

test("selects photos with click, shift-click and ctrl-click", async ({
  page,
}) => {
  await page.goto("/");
  const tiles = page.locator("[data-photo-id]");
  await expect(tiles.nth(5)).toBeVisible();

  await tiles.nth(0).click();
  await expect(page.getByTestId("selection-count")).toHaveText("1 selected");
  await tiles.nth(3).click({ modifiers: ["Shift"] });
  await expect(page.getByTestId("selection-count")).toHaveText("4 selected");
  await tiles.nth(5).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.getByTestId("selection-count")).toHaveText("5 selected");
  await expect(tiles.nth(2)).toHaveAttribute("aria-pressed", "true");

  // Or with the mouse alone: each tile's checkbox adds or removes it.
  const checks = page.getByTestId("tile-check");
  await checks.nth(5).click();
  await expect(page.getByTestId("selection-count")).toHaveText("4 selected");
  await page.keyboard.press("Escape");
  await tiles.nth(1).hover();
  await checks.nth(1).click();
  await tiles.nth(4).hover();
  await checks.nth(4).click();
  await expect(page.getByTestId("selection-count")).toHaveText("2 selected");
  await page.getByTestId("open-compare").click();
  await expect(page.getByTestId("compare-pane")).toHaveCount(2);
});

test("text can be selected only where one types", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-photo-id]").first()).toBeVisible();
  const chosen = () => page.evaluate(() => getSelection()?.toString().trim());
  await page.getByTestId("library-count").dblclick();
  expect(await chosen()).toBe("");
  const search = page.getByTestId("search");
  await search.fill("beach");
  await search.dblclick();
  expect(
    await search.evaluate((el: HTMLInputElement) =>
      el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0),
    ),
  ).toBe("beach");
});

test("selects every photo with Ctrl+A right after the app opens", async ({
  page,
  request,
}) => {
  const { total } = await call<{ total: number }>(
    request,
    "photo_facets",
    null,
  );
  await page.goto("/");
  await expect(page.locator("[data-photo-id]").first()).toBeVisible();

  // Nothing was clicked or focused, and most photos are not loaded.
  await page.keyboard.press("ControlOrMeta+a");
  await expect(page.getByTestId("selection-count")).toHaveText(
    `${total} selected`,
  );
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("selection-count")).toHaveCount(0);

  // The same from a menu, as macOS's Edit menu does it: no key arrives.
  await page.locator("[data-photo-id]").first().click();
  await page.evaluate(() => document.execCommand("selectAll"));
  await expect(page.getByTestId("selection-count")).toHaveText(
    `${total} selected`,
  );
  expect(await page.evaluate(() => String(getSelection()))).toBe("");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("selection-count")).toHaveCount(0);

  // In a text field it selects the text.
  await page.getByTestId("search").fill("beach");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await expect(page.getByTestId("search")).toHaveValue("");
  await expect(page.getByTestId("selection-count")).toHaveCount(0);
});

test("opens and closes the preview with Space", async ({ page }) => {
  await page.goto("/");
  const tiles = page.locator("[data-photo-id]");
  await expect(tiles.nth(1)).toBeVisible();
  const timeline = page.getByTestId("timeline");
  const loupe = page.getByTestId("loupe");

  // Nothing selected: the first photo on screen. The grid does not scroll.
  await page.keyboard.press("Space");
  await expect(loupe).toBeVisible();
  await page.keyboard.press("Space");
  await expect(loupe).toBeHidden();
  await expect(tiles.nth(0)).toHaveAttribute("aria-pressed", "true");
  expect(await timeline.evaluate((el) => el.scrollTop)).toBe(0);

  // It does not press the button that has the focus.
  await page.getByTestId("toggle-filters").focus();
  await page.keyboard.press("Space");
  await expect(loupe).toBeVisible();
  await page.keyboard.press("Space");
  await expect(loupe).toBeHidden();
  await expect(page.getByTestId("toggle-filters")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
