import { describe, expect, it } from "vitest";
import type { PhotoGroup } from "../api";
import { groupRuns, isCard, runAt, runOf } from "./groups";

function group(
  series_id: number | null,
  count: number,
  day: string | null = "2026-10-12",
): PhotoGroup {
  return {
    series_id,
    day,
    count,
    size: count,
    likeliness: null,
    edited: false,
    start: null,
  };
}

const sections = [
  { day: "2026-10-12", start: 0, count: 5 },
  { day: "2026-10-11", start: 5, count: 2 },
  { day: null, start: 7, count: 1 },
];
const fitting = [
  group(1, 3),
  group(null, 2),
  group(9, 2, "2026-10-11"),
  group(null, 1, null),
];

describe("groupRuns", () => {
  it("places the runs in the photo list", () => {
    expect(groupRuns(fitting, sections)?.map((r) => r.start)).toEqual([
      0, 3, 5, 7,
    ]);
    expect(groupRuns([], [])).toEqual([]);
  });

  it("skips runs without photos", () => {
    const groups = [group(4, 0), ...fitting, group(5, 0)];
    expect(groupRuns(groups, sections)).toHaveLength(4);
  });

  it.each<[string, PhotoGroup[]]>([
    ["too few photos", fitting.slice(0, 3)],
    ["too many photos", [...fitting, group(null, 1, null)]],
    ["a run over the end of its day", [group(1, 6), ...fitting.slice(2)]],
    [
      "a run on another day",
      [group(1, 3), group(null, 2, "2026-10-11"), ...fitting.slice(2)],
    ],
    ["no runs", []],
  ])("does not fit the days with %s", (_name, groups) => {
    expect(groupRuns(groups, sections)).toBeNull();
  });
});

describe("finding runs", () => {
  const runs = groupRuns(fitting, sections);

  it.each([
    [0, 0],
    [2, 0],
    [3, 3],
    [6, 5],
    [7, 7],
  ])("photo %i is in the run starting at %i", (index, start) => {
    expect(runAt(runs, index)?.start).toBe(start);
  });

  it("finds nothing outside the list or without runs", () => {
    expect(runAt(runs, -1)).toBeUndefined();
    expect(runAt(runs, 8)).toBeUndefined();
    expect(runAt(null, 0)).toBeUndefined();
  });

  it("finds a series, but not the photos in none", () => {
    expect(runOf(runs, 9)?.start).toBe(5);
    expect(runOf(runs, 77)).toBeUndefined();
    expect(runOf(runs, null)).toBeUndefined();
    expect(runOf(null, 9)).toBeUndefined();
  });

  it("draws only series with two or more visible photos as cards", () => {
    expect(runs?.map(isCard)).toEqual([true, false, true, false]);
    expect(isCard({ group: group(3, 1), start: 0 })).toBe(false);
  });
});
