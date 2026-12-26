import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalendarDay, PhotoQuery } from "../api";
import { Calendar } from "./calendar.svelte";
import CalendarView from "./CalendarView.svelte";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

const day = (day: string, photos = 1, cover_id = 1): CalendarDay => ({
  day,
  photos,
  series: 0,
  cover_id,
});

/** Newest first, with a gap of months and a year without photos. */
const DAYS = [
  day("2026-12-12", 42, 7),
  day("2026-12-03", 3, 8),
  day("2026-08-20", 5, 9),
  day("2024-02-10", 1, 10),
];

async function setup(
  props: { at?: string | null } = {},
  days: CalendarDay[] = DAYS,
  filter: PhotoQuery = {},
) {
  const calendarDays = vi.fn(async () => days);
  const calendar = new Calendar({ calendarDays });
  const onopen = vi.fn();
  const view = render(CalendarView, { calendar, onopen, ...props });
  await calendar.load(filter);
  await tick();
  return { calendar, calendarDays, onopen, ...view };
}

const month = () => screen.getByTestId("calendar-month").textContent?.trim();
const cell = (day: string) =>
  document.querySelector<HTMLElement>(`[data-day="${day}"]`)!;
const press = async (key: string) => {
  await fireEvent.keyDown(document.activeElement!, { key });
  await tick();
  await tick();
};

async function goTo(date: string) {
  await fireEvent.input(screen.getByTestId("calendar-date"), {
    target: { value: date },
  });
  await fireEvent.click(screen.getByTestId("calendar-go"));
  await tick();
}

describe("CalendarView", () => {
  it("opens at the newest month, its days with a cover and a count", async () => {
    const { onopen } = await setup();
    expect(month()).toBe("December 2026");
    expect(screen.getByTestId("calendar-summary")).toHaveTextContent(
      "45 photos on 2 days",
    );
    const busy = screen.getByRole("button", {
      name: "Saturday, December 12, 2026, 42 photos",
    });
    expect(busy).toHaveTextContent("42");
    expect(busy.querySelector("img")!.src).toMatch(/grid\/7/);
    // A day without photos is no button.
    expect(cell("2026-12-13").tagName).toBe("DIV");
    expect(cell("2026-12-13")).toHaveAccessibleName(
      "Sunday, December 13, 2026, no photos",
    );
    await fireEvent.click(busy);
    expect(onopen).toHaveBeenCalledWith("2026-12-12");
  });

  it("is a grid of weeks that start as they do here", async () => {
    await setup();
    expect(
      screen.getByRole("grid", { name: "December 2026" }),
    ).toBeInTheDocument();
    const names = screen.getAllByRole("columnheader");
    // jsdom's language is American English.
    expect(names[0]).toHaveAccessibleName("Sunday");
    expect(names).toHaveLength(7);
    for (const row of screen.getAllByRole("row").slice(1))
      expect(row.children).toHaveLength(7);
  });

  it("shows the date where a cover cannot be shown", async () => {
    await setup();
    await fireEvent.error(cell("2026-12-12").querySelector("img")!);
    expect(cell("2026-12-12").querySelector("img")).toBeNull();
    expect(cell("2026-12-12")).toHaveTextContent("12");
  });

  it("moves by months, and jumps over those without photos", async () => {
    await setup();
    expect(screen.getByTestId("calendar-next")).toBeDisabled();
    await fireEvent.click(screen.getByTestId("calendar-previous"));
    expect(month()).toBe("November 2026");
    expect(screen.getByTestId("calendar-summary")).toHaveTextContent(
      "No photos this month",
    );
    // December is right next to it: no jump needed.
    expect(screen.queryByTestId("calendar-jump-later")).toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: "Aug 2026" }));
    expect(month()).toBe("August 2026");
    await fireEvent.click(screen.getByTestId("calendar-jump-earlier"));
    expect(month()).toBe("February 2024");
    expect(screen.getByTestId("calendar-previous")).toBeDisabled();
    await fireEvent.click(screen.getByTestId("calendar-latest"));
    expect(month()).toBe("December 2026");
  });

  it("goes to any month of any year, each with its photos", async () => {
    await setup();
    const years = screen.getByTestId<HTMLSelectElement>("calendar-year");
    expect([...years.options].map((o) => o.text)).toEqual([
      "2026 (50 photos)",
      "2025 (0 photos)",
      "2024 (1 photo)",
    ]);
    expect(
      screen.getByRole("button", { name: "August 2026: 5 photos" }),
    ).toHaveTextContent("Aug 5");
    expect(screen.getByTestId("calendar-month-2026-12")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByTestId("calendar-month-2026-09")).toBeDisabled();
    await fireEvent.click(screen.getByTestId("calendar-month-2026-08"));
    expect(month()).toBe("August 2026");
    await fireEvent.change(years, { target: { value: "2024" } });
    expect(month()).toBe("February 2024");
  });

  it("opens the day of a date", async () => {
    const { onopen } = await setup();
    expect(screen.getByTestId("calendar-go")).toBeDisabled();
    await goTo("2026-08-20");
    expect(onopen).toHaveBeenCalledWith("2026-08-20");
  });

  it("offers the nearest days when a date has no photos", async () => {
    const { onopen } = await setup();
    await goTo("2025-06-01");
    expect(onopen).not.toHaveBeenCalled();
    expect(month()).toBe("June 2025");
    const missing = screen.getByTestId("calendar-missing");
    expect(missing).toHaveTextContent("No photos on Sunday, June 1, 2025.");
    expect(
      screen.getAllByTestId("calendar-nearest").map((b) => b.textContent),
    ).toEqual(["February 10, 2024", "August 20, 2026"]);
    await fireEvent.click(screen.getAllByTestId("calendar-nearest")[1]!);
    expect(onopen).toHaveBeenCalledWith("2026-08-20");
    // Gone once something else is done.
    await fireEvent.click(screen.getByTestId("calendar-latest"));
    expect(screen.queryByTestId("calendar-missing")).toBeNull();
  });

  it("has only one day after a date before all photos", async () => {
    await setup();
    await goTo("2019-03-05");
    expect(month()).toBe("March 2019");
    expect(screen.getAllByTestId("calendar-nearest")).toHaveLength(1);
    // Its year is among the years to choose from, to be shown as chosen.
    expect(screen.getByTestId("calendar-year")).toHaveValue("2019");
  });

  it("starts at the day looked at last, with the keys on it", async () => {
    await setup({ at: "2026-08-20" });
    expect(month()).toBe("August 2026");
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(cell("2026-08-20")),
    );
  });

  it("does not take the keys from a control in use", async () => {
    const other = document.createElement("button");
    document.body.append(other);
    other.focus();
    await setup({ at: "2026-08-20" });
    await tick();
    expect(document.activeElement).toBe(other);
    other.remove();
  });

  it("moves between days with the keys, into other months too", async () => {
    const { onopen } = await setup();
    // One stop for the Tab key.
    expect(document.querySelectorAll('[data-day][tabindex="0"]')).toHaveLength(
      1,
    );
    cell("2026-12-12").focus();
    await press("ArrowLeft");
    expect(document.activeElement).toBe(cell("2026-12-11"));
    await press("Home");
    expect(document.activeElement).toBe(cell("2026-12-06"));
    await press("ArrowUp");
    expect(month()).toBe("November 2026");
    expect(document.activeElement).toBe(cell("2026-11-29"));
    await press("ArrowDown");
    await press("End");
    expect(document.activeElement).toBe(cell("2026-12-12"));
    await press("PageUp");
    expect(document.activeElement).toBe(cell("2026-11-12"));
    await press("PageDown");
    await press("ArrowRight");
    expect(document.activeElement).toBe(cell("2026-12-13"));
    // Enter presses the button of a day with photos, which opens it.
    await press("ArrowLeft");
    await fireEvent.click(document.activeElement!);
    expect(onopen).toHaveBeenCalledWith("2026-12-12");
  });

  it("goes on with the keys from a day clicked", async () => {
    await setup();
    cell("2026-12-22").focus();
    await press("ArrowRight");
    expect(document.activeElement).toBe(cell("2026-12-23"));
  });

  it("leaves other keys to the library", async () => {
    await setup();
    cell("2026-12-12").focus();
    const e = new KeyboardEvent("keydown", {
      key: "z",
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    cell("2026-12-12").dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });

  it("says once where a night past midnight is", async () => {
    await setup();
    expect(screen.getAllByText(/runs past midnight/)).toHaveLength(1);
  });

  it.each(["Pacific/Kiritimati", "America/Los_Angeles"])(
    "has the pictures' own days with the computer in %s",
    async (zone) => {
      vi.stubEnv("TZ", zone);
      const { onopen } = await setup();
      const label = "Saturday, December 12, 2026, 42 photos";
      // The last column: a Saturday.
      const saturday = screen.getByRole("button", { name: label });
      const week = saturday.closest('[role="row"]')!;
      expect([...week.children].indexOf(saturday.parentElement!)).toBe(6);
      await fireEvent.click(saturday);
      expect(onopen).toHaveBeenCalledWith("2026-12-12");
    },
  );

  it("follows the filters without losing its place", async () => {
    const { calendar, calendarDays } = await setup();
    await fireEvent.click(screen.getByTestId("calendar-month-2026-08"));
    calendarDays.mockResolvedValue([DAYS[0]!]);
    await calendar.load({ min_rating: 3 });
    await tick();
    expect(month()).toBe("August 2026");
    await goTo("2026-12-03");
    expect(screen.getByTestId("calendar-missing")).toHaveTextContent(
      "No photos on Thursday, December 3, 2026 match the filters.",
    );
  });
});

describe("CalendarView without days", () => {
  it("says that no photo has a date yet", async () => {
    await setup({}, []);
    expect(screen.getByTestId("calendar-empty")).toHaveTextContent(
      "No photos with a date yet",
    );
  });

  it("says that the filters leave none", async () => {
    await setup({}, [], { min_rating: 5 });
    expect(screen.getByTestId("calendar-empty")).toHaveTextContent(
      "No photos with a date match the filters",
    );
  });

  it("says that it is loading, then why it could not, and tries again", async () => {
    const calendarDays = vi
      .fn()
      .mockRejectedValueOnce(new Error("disk is gone"))
      .mockResolvedValueOnce(DAYS);
    const calendar = new Calendar({ calendarDays });
    render(CalendarView, { calendar, onopen: vi.fn() });
    expect(screen.getByTestId("calendar-loading")).toBeInTheDocument();
    await calendar.load({});
    await tick();
    expect(screen.getByRole("alert")).toHaveTextContent("disk is gone");
    expect(screen.queryByTestId("calendar-loading")).toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await vi.waitFor(() => expect(month()).toBe("December 2026"));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
