import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addDays,
  addMonths,
  dayLabel,
  indexDays,
  isDay,
  lastOf,
  monthLabel,
  narrows,
  neighbours,
  rangeLabel,
  sameDayIn,
  weekdays,
  weeksOf,
  weekPlace,
  weekStart,
} from "./calendar-days";

const day = (day: string, photos = 1) => ({
  day,
  photos,
  series: 0,
  cover_id: 1,
});

afterEach(() => vi.unstubAllEnvs());

describe("days", () => {
  it.each([
    ["2026-12-12", true],
    ["2024-02-29", true],
    ["2026-02-29", false],
    ["2026-13-01", false],
    ["2026-1-1", false],
    ["", false],
  ])("%s is a day: %s", (text, expected) => {
    expect(isDay(text)).toBe(expected);
  });

  it("counts over the ends of months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -13)).toBe("2024-12");
    expect(lastOf("2026-02")).toBe("2026-02-28");
    expect(sameDayIn("2026-02", "2026-01-31")).toBe("2026-02-28");
    expect(sameDayIn("2026-03", "2026-01-31")).toBe("2026-03-31");
  });

  // Fourteen hours ahead of UTC, and eight behind it with summer time.
  it.each(["Pacific/Kiritimati", "America/Los_Angeles", "Asia/Kathmandu"])(
    "are the same with the computer in %s",
    (zone) => {
      vi.stubEnv("TZ", zone);
      expect(new Date("2026-01-15T00:00:00Z").getTimezoneOffset()).not.toBe(0);
      expect(dayLabel("2026-12-12")).toBe("Saturday, December 12, 2026");
      expect(dayLabel("2026-03-08", "long")).toBe("March 8, 2026");
      expect(monthLabel("2026-12")).toBe("December 2026");
      expect(monthLabel("2026-01", "monthShort")).toBe("Jan");
      // Days on which clocks change.
      expect(addDays("2026-03-08", 1)).toBe("2026-03-09");
      expect(addDays("2026-11-01", 1)).toBe("2026-11-02");
      expect(weeksOf("2026-11", 1)[0]).toEqual([
        ...Array<null>(6).fill(null),
        "2026-11-01",
      ]);
      expect(rangeLabel("2026-05-03", "2026-05-07")).toMatch(
        /^May 3\s–\s7, 2026$/,
      );
    },
  );
});

describe("weeks", () => {
  it("start on the day asked for and hold every day once", () => {
    const monday = weeksOf("2026-12", 1);
    expect(monday).toHaveLength(5);
    expect(monday[0]).toEqual([
      null,
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
    const sunday = weeksOf("2026-12", 7);
    expect(sunday[0]!.slice(0, 3)).toEqual([null, null, "2026-12-01"]);
    for (const weeks of [monday, sunday])
      expect(weeks.flat().filter(Boolean)).toHaveLength(31);
    // Four weeks exactly.
    expect(weeksOf("2027-02", 1)).toHaveLength(4);
  });

  it("place a day by their first weekday", () => {
    expect(weekPlace("2026-12-12", 1)).toBe(5);
    expect(weekPlace("2026-12-12", 7)).toBe(6);
  });

  it("start where the interface language is spoken here", () => {
    expect(weekStart("en", ["en-US"])).toBe(7);
    expect(weekStart("en", ["de-DE", "en-GB", "en-US"])).toBe(1);
    expect(weekStart("de", ["en-US"])).toBe(1);
  });

  it("start on Monday when the browser does not know", () => {
    const locale = vi.spyOn(Intl, "Locale").mockImplementation(function () {
      return {} as Intl.Locale;
    } as never);
    expect(weekStart("en", ["en-US"])).toBe(1);
    locale.mockRestore();
  });

  it("are headed by their weekdays", () => {
    expect(weekdays(7).map((d) => d.short)).toEqual(
      "Sun Mon Tue Wed Thu Fri Sat".split(" "),
    );
    expect(weekdays(1)[0]!.long).toBe("Monday");
  });
});

describe("indexDays", () => {
  it("counts months, and years without photos too", () => {
    const index = indexDays([
      day("2026-05-07", 4),
      day("2026-05-03", 2),
      day("2024-01-01", 3),
    ]);
    expect(index.byMonth.get("2026-05")).toEqual({
      photos: 6,
      days: 2,
      first: "2026-05-03",
    });
    expect(index.byDay.get("2024-01-01")?.photos).toBe(3);
    expect(index.years).toEqual([
      { year: "2026", photos: 6 },
      { year: "2025", photos: 0 },
      { year: "2024", photos: 3 },
    ]);
  });

  it("copes without days", () => {
    expect(indexDays([]).years).toEqual([]);
  });
});

describe("neighbours", () => {
  const days = [day("2026-05-07"), day("2026-05-03"), day("2024-01-01")];

  it.each([
    ["2026-05-03", "2024-01-01", "2026-05-07"],
    ["2026-05-07", "2026-05-03", undefined],
    ["2024-01-01", undefined, "2026-05-03"],
    // Days without photos.
    ["2026-05-05", "2026-05-03", "2026-05-07"],
    ["2030-01-01", "2026-05-07", undefined],
    ["1999-01-01", undefined, "2024-01-01"],
  ])("of %s are %s and %s", (at, before, after) => {
    const near = neighbours(days, at);
    expect(near.before?.day).toBe(before);
    expect(near.after?.day).toBe(after);
  });

  it("are none without days", () => {
    expect(neighbours([], "2026-05-05")).toEqual({ before: null, after: null });
  });
});

describe("narrows", () => {
  it.each([
    [{}, false],
    [{ sort: "captured_asc", flat: true, collapse_series: true }, false],
    [{ from: undefined }, false],
    [{ min_rating: 3 }, true],
    [{ people: false }, true],
  ] as const)("%o: %s", (query, expected) => {
    expect(narrows(query)).toBe(expected);
  });
});
