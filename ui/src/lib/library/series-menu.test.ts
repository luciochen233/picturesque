import { describe, expect, it, vi } from "vitest";
import type { PhotoGroup, PhotoSummary } from "../api";
import type { GroupRun } from "./groups";
import { seriesMenu, type MenuActions } from "./series-menu";

/** Photos 1–3 are a series (2 is its best), 4 is single, 5–6 a series
 * grouped by hand. */
const photos = [1, 2, 3, 4, 5, 6].map(
  (id) =>
    ({
      id,
      series_id: id < 4 ? 1 : id > 4 ? 5 : null,
      series_size: id < 4 ? 3 : id > 4 ? 2 : 0,
      best_in_series: id === 2,
    }) as PhotoSummary,
);
const run = (series_id: number | null, start: number, count: number) =>
  ({
    group: { series_id, count, edited: series_id === 5 } as PhotoGroup,
    start,
  }) as GroupRun;
const runs = [run(1, 0, 3), run(null, 3, 1), run(5, 4, 2)];

function actions(over: Partial<MenuActions> = {}) {
  return {
    list: { photos, runs },
    mergesSelection: false,
    neighbour: vi.fn(() => undefined),
    mergeSelected: vi.fn(),
    mergeWith: vi.fn(),
    compare: vi.fn(),
    preview: vi.fn(),
    split: vi.fn(),
    chooseBest: vi.fn(),
    reset: vi.fn(),
    ...over,
  } satisfies MenuActions;
}

const ids = (index: number, header: boolean, a = actions()) =>
  seriesMenu({ index, header }, a).map((i) => i.id);

describe("seriesMenu", () => {
  it.each<[string, number, boolean, string[]]>([
    [
      "a photo inside a series",
      2,
      false,
      ["compare", "preview", "best", "split", "split-before"],
    ],
    [
      "the best photo",
      1,
      false,
      ["compare", "preview", "split", "split-before"],
    ],
    ["the first photo", 0, false, ["compare", "preview", "best", "split"]],
    ["a series' header", 0, true, ["compare", "preview", "split"]],
    [
      "a series grouped by hand",
      4,
      true,
      ["compare", "preview", "split", "reset"],
    ],
    ["a single photo", 3, false, ["preview"]],
    ["a photo that is not loaded", 99, false, []],
  ])("offers what applies to %s", (_name, index, header, expected) => {
    expect(ids(index, header)).toEqual(expected);
  });

  it("puts merging the selection first", () => {
    const a = actions({ mergesSelection: true });
    const items = seriesMenu({ index: 0, header: true }, a);
    expect(items[0]).toMatchObject({ id: "merge-selected", key: "M" });
    items[0]!.run();
    expect(a.mergeSelected).toHaveBeenCalledOnce();
  });

  it("offers the series next to it, also for a single photo", () => {
    const a = actions({ neighbour: () => runs[0] });
    const items = seriesMenu({ index: 3, header: false }, a);
    expect(items.map((i) => i.id)).toEqual([
      "preview",
      "merge-previous",
      "merge-next",
    ]);
    items[2]!.run();
    expect(a.mergeWith).toHaveBeenCalledWith(3, "next");
  });

  it("acts on the photo that was clicked", () => {
    const a = actions();
    for (const item of seriesMenu({ index: 2, header: false }, a)) item.run();
    expect(a.compare).toHaveBeenCalledWith(3, 3);
    expect(a.preview).toHaveBeenCalledWith(2);
    expect(a.chooseBest).toHaveBeenCalledWith(3);
    expect(a.split).toHaveBeenCalledTimes(2);
    expect(a.split).toHaveBeenNthCalledWith(1, 3, null);
    expect(a.split).toHaveBeenNthCalledWith(2, 3, 3);

    seriesMenu({ index: 0, header: true }, a)[0]!.run();
    expect(a.compare).toHaveBeenLastCalledWith(1, undefined);
  });

  it("takes back a photo that a split left alone", () => {
    const a = actions();
    const items = seriesMenu({ index: 3, header: false }, a, true);
    expect(items.map((i) => i.id)).toEqual(["preview", "reset"]);
    items[1]!.run();
    expect(a.reset).toHaveBeenCalledWith(4);
  });

  it("works where the timeline shows no series", () => {
    const a = actions({ list: { photos, runs: null } });
    expect(ids(5, false, a)).toEqual([
      "compare",
      "preview",
      "best",
      "split",
      "split-before",
    ]);
  });
});
