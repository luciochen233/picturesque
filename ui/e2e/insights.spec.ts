import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { jpeg } from "./fixtures";
import { call, importFiles, LIBRARY } from "./helpers";

const DAY = "2005-02-03";

const CRITIC_DEFAULTS = {
  enabled: false,
  backend: "builtin",
  server: "http://127.0.0.1:11434/v1",
  model: "qwen3-vl:4b",
  preset: "amateur",
  rubric: null,
  background: false,
  language: null,
  translate_existing: false,
  intensity: "gentle",
  score_weight: 0.25,
  potential_weight: 0.15,
};

interface Photo {
  id: number;
  file_name: string;
}

function body(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let text = "";
    req.on("data", (chunk: Buffer) => (text += chunk.toString()));
    req.on("end", () => resolve(text));
  });
}

test.afterEach(async ({ request }) => {
  await call(request, "update_settings", { critic: CRITIC_DEFAULTS });
});

/** Imports four photos and critiques them in these styles, rated 2, 4, 6 and
 * 8. The last style stays the main one. Returns the photos in that order. */
async function critiqued(
  request: APIRequestContext,
  styles: string[],
): Promise<Photo[]> {
  // A stub OpenAI-compatible server whose critiques name two problems.
  let rating = 0;
  const server = createServer((req, res) => {
    void (async () => {
      if (req.url === "/v1/models") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ data: [{ id: "tiny-vl" }] }));
        return;
      }
      await body(req);
      const critique = {
        rating,
        summary: `Too dark and a little soft: ${rating}.`,
        strengths: ["subject"],
        weaknesses: ["underexposed", "soft focus"],
        issues: ["exposure", "focus"],
      };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(critique) } }],
        }),
      );
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;

  try {
    await call(request, "update_settings", {
      library_root: LIBRARY,
      onboarding: { tour_done: true },
    });
    await importFiles(
      request,
      Object.fromEntries(
        [0, 1, 2, 3].map((i) => [
          `insights/${i}.JPG`,
          {
            bytes: jpeg(18001 + i),
            time: new Date(`${DAY}T1${i}:00:00`),
          },
        ]),
      ),
    );
    const { photos } = await call<{ photos: Photo[] }>(
      request,
      "query_photos",
      { from: DAY, to: DAY, limit: 10 },
    );
    expect(photos).toHaveLength(4);
    for (const preset of styles) {
      await call(request, "update_settings", {
        critic: {
          ...CRITIC_DEFAULTS,
          enabled: true,
          backend: "server",
          server: `http://127.0.0.1:${port}/v1`,
          model: "tiny-vl",
          preset,
        },
      });
      for (const [i, { id }] of photos.entries()) {
        rating = 2 + 2 * i;
        await call(request, "critique_photo", { photo_id: id, refresh: true });
      }
    }
    return photos;
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const openInsights = (page: Page) =>
  page
    .getByRole("navigation")
    .getByRole("button", { name: "Insights" })
    .click();

test("summarizes stored critiques into recurring problems with examples", async ({
  page,
  request,
}) => {
  await critiqued(request, ["amateur"]);

  await page.goto("/");
  await openInsights(page);
  // The e2e library is shared, so other critiques may be there as well.
  await expect(page.getByTestId("insights-issue-exposure")).toContainText(
    "Exposure",
  );
  await expect(page.getByTestId("insights-issue-focus")).toBeVisible();
  await expect(
    page
      .getByTestId("insights-issue-exposure")
      .getByTestId("insights-example")
      .first(),
  ).toBeVisible();
  await expect(page.getByTestId("insights-trend")).toBeVisible();
});

test("enlarges an example, and goes on to it in the library", async ({
  page,
  request,
}) => {
  // Only this test critiques in this style, so the examples are known.
  const photos = await critiqued(request, ["beginner"]);
  const [worst] = photos;

  await page.goto("/");
  await openInsights(page);
  const row = page.getByTestId("insights-lowest");
  await expect(row).toContainText("Lowest rated");
  const example = row.getByTestId("insights-example").first();
  await expect(example).toHaveAttribute("data-photo-id", String(worst!.id));
  await expect(example).toContainText("2.0");

  await example.click();
  const enlarged = page.getByTestId("insights-photo");
  await expect(enlarged).toContainText("2.0 / 10");
  await expect(enlarged).toContainText("a little soft: 2.");
  const image = page.getByTestId("insights-photo-image");
  await expect
    .poll(() =>
      image
        .locator("img")
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.keyboard.press("ArrowRight");
  await expect(enlarged).toContainText("4.0 / 10");
  await page.keyboard.press("ArrowLeft");
  await expect(enlarged).toContainText("2.0 / 10");

  // Beside the photo, and Escape, lead back to the insights.
  await page.mouse.click(120, 300);
  await expect(enlarged).toBeHidden();
  await example.click();
  await page.keyboard.press("Escape");
  await expect(enlarged).toBeHidden();
  await expect(example).toBeFocused();

  await example.click();
  await image.click();
  const loupe = page.getByTestId("loupe-image");
  await expect(loupe).toHaveAttribute("alt", worst!.file_name);
  await expect(page.getByTestId("regroup-notice")).toBeHidden();
  // Closing it leaves the user at the photo.
  await page.keyboard.press("Escape");
  await expect(loupe).toBeHidden();
  const tile = page.locator(`button.tile[data-photo-id="${worst!.id}"]`);
  await expect(tile).toBeInViewport();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
});

test("clears a filter that hides the photo, and says so", async ({
  page,
  request,
}) => {
  const photos = await critiqued(request, ["beginner"]);
  const best = photos[3]!;

  await page.goto("/");
  await page
    .getByTestId("filter-panel")
    .getByRole("button", { name: /^Picks/ })
    .click();
  await expect(page.getByTestId("clear-filters")).toBeVisible();
  await openInsights(page);
  await page
    .getByTestId("insights-highest")
    .getByTestId("insights-example")
    .first()
    .click();
  await page.getByTestId("insights-photo-library").click();

  await expect(page.getByTestId("loupe-image")).toHaveAttribute(
    "alt",
    best.file_name,
  );
  await expect(page.getByTestId("regroup-notice")).toContainText("cleared");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("clear-filters")).toBeHidden();
});

test("switches between the styles that have critiques", async ({
  page,
  request,
}) => {
  await critiqued(request, ["beginner", "amateur"]);

  await page.goto("/");
  await openInsights(page);
  const amateur = page.getByTestId("insights-style-amateur");
  const beginner = page.getByTestId("insights-style-beginner");
  await expect(amateur).toHaveAttribute("aria-checked", "true");
  await beginner.click();
  await expect(beginner).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("insights-rating")).toContainText("5.0 / 10");

  // The choice is still there after a look at another tab.
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Library" })
    .click();
  await openInsights(page);
  await expect(beginner).toHaveAttribute("aria-checked", "true");
});
