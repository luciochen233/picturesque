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
    stacks: { stacked: false, expanded: new Set<number>() },
    mergesSelection: false,
    neighbour: vi.fn(() => undefined),
    mergeSelected: vi.fn(),
    mergeWith: vi.fn(),
    compare: vi.fn(),
    preview: vi.fn(),
    split: vi.fn(),
    chooseBest: vi.fn(),
    reset: vi.fn(),
    addToProject: vi.fn(),
    ...over,
  } satisfies MenuActions;
}

const ids = (index: number, header: boolean, a: MenuActions = actions()) =>
  seriesMenu({ index, header }, a).map((i) => i.id);

describe("seriesMenu", () => {
  it.each<[string, number, boolean, string[]]>([
    [
      "a photo inside a series",
      2,
      false,
      ["compare", "preview", "best", "add-to-project", "split-before"],
    ],
    [
      "the best photo",
      1,
      false,
      ["compare", "preview", "add-to-project", "split-before"],
    ],
    [
      "the first photo",
      0,
      false,
      ["compare", "preview", "best", "add-to-project"],
    ],
    ["a series' header", 0, true, ["compare", "preview", "add-to-project"]],
    [
      "a series grouped by hand",
      4,
      true,
      ["compare", "preview", "add-to-project", "reset"],
    ],
    ["a single photo", 3, false, ["preview", "add-to-project"]],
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
      "add-to-project",
      "merge-previous",
      "merge-next",
    ]);
    items[3]!.run();
    expect(a.mergeWith).toHaveBeenCalledWith(3, "next");
  });

  it("acts on the photo that was clicked", () => {
    const a = actions();
    for (const item of seriesMenu({ index: 2, header: false }, a)) item.run();
    expect(a.compare).toHaveBeenCalledWith(3, 3);
    expect(a.preview).toHaveBeenCalledWith(2);
    expect(a.chooseBest).toHaveBeenCalledWith(3);
    expect(a.split).toHaveBeenCalledExactlyOnceWith(3);

    seriesMenu({ index: 0, header: true }, a)[0]!.run();
    expect(a.compare).toHaveBeenLastCalledWith(1, undefined);
  });

  it("takes back a photo that a split left alone", () => {
    const a = actions();
    const items = seriesMenu({ index: 3, header: false }, a, true);
    expect(items.map((i) => i.id)).toEqual([
      "preview",
      "add-to-project",
      "reset",
    ]);
    items[2]!.run();
    expect(a.reset).toHaveBeenCalledWith(4);
  });

  it("works where the timeline shows no series", () => {
    const a = actions({ list: { photos, runs: null } });
    expect(ids(5, false, a)).toEqual([
      "compare",
      "preview",
      "best",
      "add-to-project",
      "split-before",
    ]);
  });

  it("splits no series that stands stacked behind the photo", () => {
    const stacked = { stacked: true, expanded: new Set<number>() };
    expect(ids(2, false, actions({ stacks: stacked }))).not.toContain(
      "split-before",
    );
    stacked.expanded.add(1);
    expect(ids(2, false, actions({ stacks: stacked }))).toContain(
      "split-before",
    );
  });

  it("puts photos or whole series into projects, and takes them out", () => {
    const run = (header: boolean, id: string, a: MenuActions) =>
      seriesMenu({ index: 0, header }, a)
        .find((i) => i.id === id)!
        .run();
    const a = actions();
    run(false, "add-to-project", a);
    run(true, "add-to-project", a);
    expect(vi.mocked(a.addToProject).mock.calls).toEqual([[false], [true]]);

    // Only in an opened project is there one to take them out of.
    expect(ids(0, false, a)).not.toContain("remove-from-project");
    const removeFromProject = vi.fn();
    run(true, "remove-from-project", actions({ removeFromProject }));
    expect(removeFromProject).toHaveBeenCalledWith(true);
  });
});
