import { describe, expect, it } from "vitest";
import { CalendarCursor } from "./calendar-cursor.svelte";
import { indexDays } from "./calendar-days";

const DAYS = ["2026-12-12", "2026-12-03", "2026-08-20", "2024-02-10"];

function setup(days = DAYS, start: string | null = null) {
  const index = indexDays(
    days.map((day) => ({ day, photos: 1, series: 0, cover_id: 1 })),
  );
  return new CalendarCursor(
    () => index,
    () => start,
  );
}

describe("CalendarCursor", () => {
  it("starts at the newest day, or where it is told to", () => {
    expect(setup().day).toBe("2026-12-12");
    expect(setup().month).toBe("2026-12");
    expect(setup(DAYS, "2024-02-10").month).toBe("2024-02");
    expect(setup([]).day).toBeNull();
    expect(setup([]).month).toBeNull();
  });

  it("knows the nearest months with photos", () => {
    const cursor = setup();
    expect([cursor.earlier, cursor.later]).toEqual(["2026-08", null]);
    cursor.show("2026-08");
    expect([cursor.earlier, cursor.later]).toEqual(["2024-02", "2026-12"]);
    cursor.show("2025-03");
    expect([cursor.earlier, cursor.later]).toEqual(["2024-02", "2026-08"]);
  });

  it("steps over the end of a month, not beyond the photos", () => {
    const cursor = setup();
    cursor.go("2026-12-01");
    cursor.step(-1);
    expect(cursor.day).toBe("2026-11-30");
    cursor.go("2026-12-31");
    cursor.step(1);
    expect(cursor.day).toBe("2026-12-31");
    cursor.go("2024-02-01");
    cursor.step(-7);
    expect(cursor.day).toBe("2024-02-01");
  });

  it("pages by months, keeping the day where there is one", () => {
    const cursor = setup();
    cursor.go("2026-12-31");
    cursor.page(-1);
    expect(cursor.day).toBe("2026-11-30");
    cursor.page(1);
    cursor.page(1);
    expect(cursor.day).toBe("2026-12-30");
  });

  it("shows a month at its first day with photos", () => {
    const cursor = setup();
    cursor.show("2026-12");
    expect(cursor.day).toBe("2026-12-03");
    cursor.show("2026-10");
    expect(cursor.day).toBe("2026-10-01");
  });

  it("shows a year at the nearest month with photos", () => {
    const cursor = setup();
    cursor.showYear("2024");
    expect(cursor.day).toBe("2024-02-10");
    cursor.showYear("2026");
    expect(cursor.month).toBe("2026-08");
    cursor.showYear("2025");
    expect(cursor.month).toBe("2025-08");
    cursor.latest();
    expect(cursor.day).toBe("2026-12-12");
  });

  it("says when a day asked for has no photos, until going on", () => {
    const cursor = setup();
    expect(cursor.goTo("2026-08-20")).toBe(true);
    expect(cursor.missing).toBeNull();
    expect(cursor.goTo("2026-08-21")).toBe(false);
    expect(cursor.missing).toBe("2026-08-21");
    expect(cursor.month).toBe("2026-08");
    cursor.step(1);
    expect(cursor.missing).toBeNull();
  });

  it("finds back from a day before all photos", () => {
    const cursor = setup();
    cursor.goTo("2019-03-05");
    expect(cursor.earlier).toBeNull();
    cursor.page(-1);
    expect(cursor.month).toBe("2019-03");
    cursor.page(1);
    expect(cursor.month).toBe("2019-04");
  });
});
