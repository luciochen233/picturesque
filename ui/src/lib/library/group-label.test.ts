import { describe, expect, it } from "vitest";
import {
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
