import { expect, test, type APIRequestContext } from "@playwright/test";
import { jpegTaken } from "./fixtures";
import { call, importFiles } from "./helpers";

type Day = { day: string; photos: number; series: number };

/** Imports photos taken at these local times, all by one camera. */
async function importTaken(
  request: APIRequestContext,
  folder: string,
  seed: number,
  times: string[],
  offset?: string,
) {
  await importFiles(
    request,
    Object.fromEntries(
      times.map((at, i) => [
        `${folder}/${i}.JPG`,
        { bytes: jpegTaken(seed + i, { at, offset }) },
      ]),
    ),
  );
}

/** Waits until the days from `from` to `to` have these photos: days are
 * settled with the series, a moment after the import. */
async function waitForDays(
  request: APIRequestContext,
  from: string,
  to: string,
  expected: Record<string, number>,
) {
  await expect
    .poll(
      async () => {
        const days = await call<Day[]>(request, "calendar_days", {
          filter: { from, to },
        });
        return Object.fromEntries(days.map((d) => [d.day, d.photos]));
      },
      { timeout: 60_000 },
    )
    .toEqual(expected);
}

test("opens a day from the calendar and goes on to the next one", async ({
  page,
  request,
}) => {
  await importTaken(request, "calendar", 16000, [
    "1994-03-12T09:00:00",
    "1994-03-12T12:00:00",
    "1994-03-20T15:00:00",
  ]);
  await waitForDays(request, "1994-03-01", "1994-03-31", {
    "1994-03-12": 2,
    "1994-03-20": 1,
  });

  await page.goto("/");
  await page.getByTestId("view-calendar").click();
  const month = page.getByTestId("calendar-month");
  await expect(month).toBeVisible();
  await expect(page.getByTestId("calendar-note")).toBeVisible();

  // Any day of any year: the year, the month, the day.
  await page.getByTestId("calendar-year").selectOption("1994");
  await expect(month).toHaveText("March 1994");
  await expect(page.getByTestId("calendar-summary")).toHaveText(
    "3 photos on 2 days",
  );
  const day = page.getByRole("button", {
    name: "Saturday, March 12, 1994, 2 photos",
  });
  await expect
    .poll(() =>
      day.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.screenshot({ path: test.info().outputPath("calendar.png") });
  await day.click();

  const title = page.getByTestId("day-title");
  const tiles = page.getByTestId("timeline").locator("button.tile");
  await expect(title).toHaveText("Saturday, March 12, 1994");
  await expect(page.getByTestId("day-counts")).toHaveText("2 photos");
  await expect(tiles).toHaveCount(2);

  await page.getByTestId("day-next").click();
  await expect(title).toHaveText("Sunday, March 20, 1994");
  await expect(tiles).toHaveCount(1);

  // Back at the month of that day.
  await page.getByTestId("day-back").click();
  await expect(page.getByTestId("day-bar")).toHaveCount(0);
  await expect(month).toHaveText("March 1994");
});

test("goes to a date, or to the nearest day with photos", async ({
  page,
  request,
}) => {
  await importTaken(request, "dates", 16010, [
    "1992-06-10T09:00:00",
    "1992-06-28T09:00:00",
  ]);
  await waitForDays(request, "1992-06-01", "1992-06-30", {
    "1992-06-10": 1,
    "1992-06-28": 1,
  });

  await page.goto("/");
  await page.getByTestId("view-calendar").click();
  await page.getByTestId("calendar-date").fill("1992-06-15");
  await page.getByTestId("calendar-go").click();
  await expect(page.getByTestId("calendar-month")).toHaveText("June 1992");
  await expect(page.getByTestId("calendar-missing")).toContainText(
    "No photos on Monday, June 15, 1992.",
  );
  await expect(page.getByTestId("calendar-nearest")).toHaveText([
    "June 10, 1992",
    "June 28, 1992",
  ]);
  await page.getByTestId("calendar-nearest").last().click();
  await expect(page.getByTestId("day-title")).toHaveText(
    "Sunday, June 28, 1992",
  );

  // A day with photos opens at once.
  await page.getByTestId("day-back").click();
  await page.getByTestId("calendar-date").fill("1992-06-10");
  await page.getByTestId("calendar-date").press("Enter");
  await expect(page.getByTestId("day-title")).toHaveText(
    "Wednesday, June 10, 1992",
  );
});

test("moves between days with the keyboard", async ({ page, request }) => {
  await importTaken(request, "keys", 16020, [
    "1991-08-31T09:00:00",
    "1991-09-01T09:00:00",
  ]);
  await waitForDays(request, "1991-08-01", "1991-09-30", {
    "1991-08-31": 1,
    "1991-09-01": 1,
  });

  await page.goto("/");
  await page.getByTestId("view-calendar").click();
  await page.getByTestId("calendar-year").selectOption("1991");
  await page.getByTestId("calendar-month-1991-09").click();
  const month = page.getByTestId("calendar-month");
  await expect(month).toHaveText("September 1991");
  await page.locator('[data-day="1991-09-01"]').focus();
  await page.keyboard.press("ArrowLeft");
  await expect(month).toHaveText("August 1991");
  await expect(page.locator('[data-day="1991-08-31"]')).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("day-title")).toHaveText(
    "Saturday, August 31, 1991",
  );
});

// Far from the zone the photos were taken in.
test.describe("with the computer in another time zone", () => {
  test.use({ timezoneId: "Pacific/Kiritimati" });

  test("shows a series that crosses midnight under its first day", async ({
    page,
    request,
  }) => {
    // One series from before midnight, and a photo of the next morning.
    await importTaken(
      request,
      "midnight",
      16030,
      [
        "1995-07-14T23:59:56",
        "1995-07-14T23:59:58",
        "1995-07-15T00:00:00",
        "1995-07-15T00:00:02",
        "1995-07-15T10:00:00",
      ],
      "+09:00",
    );
    await waitForDays(request, "1995-07-01", "1995-07-31", {
      "1995-07-14": 4,
      "1995-07-15": 1,
    });

    await page.goto("/");
    await page.getByTestId("view-calendar").click();
    await page.getByTestId("calendar-year").selectOption("1995");
    await page
      .getByRole("button", { name: "Friday, July 14, 1995, 4 photos" })
      .click();
    await expect(page.getByTestId("day-counts")).toHaveText(
      "4 photos · 1 series",
    );
    const timeline = page.getByTestId("timeline");
    await expect(timeline.locator("button.tile")).toHaveCount(4);

    // The series in a section of its own, or all photos in one grid.
    const sections = page.getByTestId("day-sections");
    await expect(sections).toHaveAttribute("aria-pressed", "true");
    await expect(timeline.getByTestId("series-card")).toHaveCount(1);
    await sections.click();
    await expect(timeline.getByTestId("series-card")).toHaveCount(0);
    await expect(timeline.locator("button.tile")).toHaveCount(4);
    await sections.click();

    await page.getByTestId("day-next").click();
    await expect(page.getByTestId("day-title")).toHaveText(
      "Saturday, July 15, 1995",
    );
    await expect(timeline.locator("button.tile")).toHaveCount(1);
  });
});
