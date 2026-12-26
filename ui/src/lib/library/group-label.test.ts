import { afterEach, describe, expect, it, vi } from "vitest";
import {
  dayHeading,
  groupTime,
  groupTitle,
  likelinessLevel,
  likelinessWord,
} from "./group-label";

describe("likeliness", () => {
  it.each([
    [1, "veryLikely", "Very likely"],
    [0.8, "veryLikely", "Very likely"],
    [0.79, "likely", "Likely"],
    [0.6, "likely", "Likely"],
    [0.59, "unsure", "Unsure"],
    [0, "unsure", "Unsure"],
  ])("%d is %s", (value, level, word) => {
    expect(likelinessLevel(value)).toBe(level);
    expect(likelinessWord(value)).toBe(word);
  });
});

describe("groupTitle", () => {
  it("counts the photos, and those in view when some are hidden", () => {
    expect(groupTitle({ count: 9, size: 9 })).toBe("Series · 9 photos");
    expect(groupTitle({ count: 4, size: 9 })).toBe("Series · 4 of 9 photos");
  });
});

describe("groupTime", () => {
  it("shows the local time of day", () => {
    expect(groupTime("2026-10-12T14:03:22")).toMatch(/^(14:03|02:03 PM)$/);
  });

  it.each([null, "", "nonsense"])("is empty for %s", (start) => {
    expect(groupTime(start)).toBe("");
  });
});

describe("local times in the zone of this computer", () => {
  afterEach(() => void vi.unstubAllEnvs());

  it("shows a time that daylight saving skips here", () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    // The clocks went from 02:00 to 03:00.
    expect(new Date("2026-03-08T02:30:00").getHours()).toBe(3);
    expect(groupTime("2026-03-08T02:30:00")).toMatch(/^(02:30|02:30 AM)$/);
  });

  it("shows a day that was left out here", () => {
    vi.stubEnv("TZ", "Pacific/Apia");
    // Samoa crossed the date line.
    expect(new Date(2011, 11, 30).getDate()).toBe(31);
    expect(dayHeading("2011-12-30")).toBe("Fri, December 30, 2011");
  });

  it("leaves what is no day as it is", () => {
    expect(dayHeading("none")).toBe("none");
  });
});
