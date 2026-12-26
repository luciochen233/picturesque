import { describe, expect, it, vi } from "vitest";
import type {
  PhotoGroup,
  PhotoPage,
  PhotoQuery,
  PhotoSummary,
  RegroupedSeries,
  RegroupResult,
  SeriesAssignment,
} from "../api";
import { Culling } from "./culling.svelte";
import type { GroupRun } from "./groups";
import { LibraryCursor } from "./library-cursor.svelte";
import { Regroup, type RegroupApi } from "./regroup.svelte";
import { Selection } from "./selection.svelte";

/** A library of photos 1, 2, 3 … whose series are runs of ids: the fake
 * backend regroups them, and the list shows them. */
class Library {
  groups: number[][];
  runs: GroupRun[] = [];
  photos: PhotoSummary[] = [];
  timeOrder: "ascending" | "descending" | null = "ascending";
  ensureLoaded = vi.fn(async () => {});

  constructor(groups: number[][]) {
    this.groups = groups;
    this.show();
  }

  get total() {
    return this.photos.length;
  }

  refresh = vi.fn(async () => this.show());

  private show() {
    this.photos = this.groups.flatMap((ids) =>
      ids.map(
        (id) =>
          ({
            id,
            file_name: `${id}.jpg`,
            flag: "unflagged",
            rating: 0,
            series_id: ids.length > 1 ? ids[0] : null,
          }) as PhotoSummary,
      ),
    );
    let start = 0;
    this.runs = this.groups.map((ids) => {
      const group = {
        series_id: ids.length > 1 ? ids[0] : null,
        count: ids.length,
        size: ids.length,
      } as PhotoGroup;
      const run = { group, start };
      start += ids.length;
      return run;
    });
  }

  private snapshot(): SeriesAssignment[] {
    return this.groups.flatMap((ids) =>
      ids.map((photo_id) => ({ photo_id, group: ids[0]! })),
    );
  }

  /** Changes the series and reports it as the backend does. */
  regroup(change: () => number[][]): RegroupResult {
    const before = this.snapshot();
    const known = new Set(this.groups.map(String));
    this.groups = change();
    const series = this.groups
      .filter((ids) => !known.has(String(ids)))
      .map((ids): RegroupedSeries => ({
        series_id: ids.length > 1 ? ids[0]! : null,
        photo_ids: ids,
        // The last photo is the best one.
        best_photo_id: ids.at(-1)!,
        likeliness: null,
      }));
    return { series, before, after: this.snapshot() };
  }
}

function setup(groups = [[1, 2, 3, 4], [5, 6], [7], [8]]) {
  const library = new Library(groups);
  const has = (ids: number[]) => (g: number[]) =>
    g.some((id) => ids.includes(id));
  const api = {
    mergeSeries: vi.fn(async (ids: number[]) =>
      library.regroup(() => {
        const merged = library.groups.filter(has(ids)).flat();
        const rest = library.groups.filter((g) => !has(ids)(g));
        return [...rest, merged].sort((a, b) => a[0]! - b[0]!);
      }),
    ),
    splitSeries: vi.fn(async (id: number, before: number | null) =>
      library.regroup(() =>
        library.groups.flatMap((g) => {
          if (!g.includes(id)) return [g];
          const at = before === null ? g.length / 2 : g.indexOf(before);
          return [g.slice(0, at), g.slice(at)];
        }),
      ),
    ),
    resetSeries: vi.fn(async (id: number) =>
      library.regroup(() =>
        library.groups.flatMap((g) => (g.includes(id) ? [[...g], []] : [g])),
      ),
    ),
    assignSeries: vi.fn(async (assignments: SeriesAssignment[]) =>
      library.regroup(() => {
        const by: Record<number, number[]> = {};
        for (const a of assignments) (by[a.group!] ??= []).push(a.photo_id);
        return Object.values(by);
      }),
    ),
    queryPhotos: vi.fn(
      async (q: PhotoQuery) =>
        ({
          photos: (q.photo_ids ?? []).map((id) => ({
            id,
            file_name: `hidden-${id}.jpg`,
          })),
        }) as unknown as PhotoPage,
    ),
  } satisfies RegroupApi;
  const selection = new Selection();
  const cursor = new LibraryCursor(library, selection, {
    photoSeries: vi.fn(),
  });
  const culling = new Culling(
    {
      setDecisions: async (changes) =>
        changes.map((c) => ({
          photo_id: c.photo_id,
          flag: c.flag ?? "unflagged",
          rating: c.rating ?? 0,
        })),
    },
    library,
  );
  const expand = vi.fn();
  const goTo = vi.fn(async (_: number) => {});
  const regroup = new Regroup(
    api,
    library,
    selection,
    cursor,
    () => culling,
    expand,
    goTo,
  );
  return { library, api, selection, cursor, culling, expand, goTo, regroup };
}

describe("Regroup.mergeable", () => {
  it.each<[string, number[], boolean]>([
    ["nothing", [], false],
    ["photos of one series", [0, 1, 3], false],
    ["one single photo", [6], false],
    ["photos of two series", [0, 4], true],
    ["a series and a single photo", [0, 1, 6], true],
    ["two single photos", [6, 7], true],
  ])("with %s selected: %s", (_name, indices, expected) => {
    const { selection, regroup } = setup();
    selection.set(indices);
    expect(regroup.mergeable).toBe(expected);
  });

  it("knows the series of photos that are not loaded", () => {
    const { library, selection, regroup } = setup();
    library.photos = library.photos.slice(0, 2);
    selection.clickRange(0, 3);
    expect(regroup.mergeable).toBe(false);
    selection.clickRange(0, 5);
    expect(regroup.mergeable).toBe(true);
  });
});

describe("Regroup merging", () => {
  it("merges every selected photo and says so", async () => {
    const { api, selection, regroup } = setup();
    selection.clickRange(0, 3);
    selection.clickRange(4, 5, { toggle: true });

    await regroup.mergeSelected();

    expect(api.mergeSeries).toHaveBeenCalledWith([1, 2, 3, 4, 5, 6]);
    expect(regroup.notice).toBe(
      "Merged into one series of 6 photos. Best photo: 6.jpg.",
    );
    selection.clickRange(0, 5);
    expect(regroup.mergeable).toBe(false);
  });

  it("says what to select when one series is selected", async () => {
    const { api, selection, regroup } = setup();
    selection.clickRange(0, 3);
    await regroup.mergeSelected();
    expect(api.mergeSeries).not.toHaveBeenCalled();
    expect(regroup.hint).toMatch(/two or more series/);
    expect(regroup.said).toBe(true);
    // It is about these photos only.
    selection.click(1);
    expect(regroup.hint).toBeNull();
    expect(regroup.said).toBe(false);
    await regroup.mergeSelected();
    regroup.dismiss();
    expect(regroup.said).toBe(false);
  });

  it.each<[string, number, "previous" | "next", number[] | null]>([
    ["the series below", 1, "next", [2, 5]],
    ["the series above", 5, "previous", [6, 1]],
    ["the series above a single photo", 6, "previous", [7, 5]],
    ["no series below a single photo", 6, "next", null],
    ["nothing above the first series", 0, "previous", null],
  ])("merges with %s", async (_name, index, side, ids) => {
    const { api, regroup } = setup();
    expect(!!regroup.neighbour(index, side)).toBe(ids !== null);
    await regroup.mergeWith(index, side);
    if (ids) expect(api.mergeSeries).toHaveBeenCalledWith(ids);
    else expect(api.mergeSeries).not.toHaveBeenCalled();
  });

  it("ignores a second press while the first is working", async () => {
    const { api, selection, regroup } = setup();
    selection.clickRange(0, 5);
    await Promise.all([regroup.mergeSelected(), regroup.mergeSelected()]);
    expect(api.mergeSeries).toHaveBeenCalledTimes(1);
  });

  it("does an action asked for while an undo is still being shown", async () => {
    const { library, api, selection, culling, regroup } = setup();
    selection.clickRange(0, 5);
    await regroup.mergeSelected();
    let finish = () => {};
    const assign = api.assignSeries.getMockImplementation()!;
    api.assignSeries.mockImplementationOnce(async (assignments) => {
      await new Promise<void>((resolve) => (finish = resolve));
      return assign(assignments);
    });
    const undoing = culling.undo();
    await vi.waitFor(() => expect(api.assignSeries).toHaveBeenCalled());

    const second = library.groups[0]![1]!;
    const splitting = [regroup.split(second), regroup.split(second)];
    expect(api.splitSeries).not.toHaveBeenCalled();
    finish();
    await Promise.all([undoing, ...splitting]);
    // Once: the second press is still a repeat of the first.
    expect(api.splitSeries).toHaveBeenCalledTimes(1);
    expect(regroup.working).toBe(false);
  });

  it("shows that it is working, and undo waits for it", async () => {
    const { library, api, selection, culling, regroup } = setup();
    const start = structuredClone(library.groups);
    await culling.flag([6], "pick");
    let finish = () => {};
    const merge = api.mergeSeries.getMockImplementation()!;
    api.mergeSeries.mockImplementationOnce(async (ids) => {
      await new Promise<void>((resolve) => (finish = resolve));
      return merge(ids);
    });
    selection.clickRange(0, 5);
    const merging = regroup.mergeSelected();
    await vi.waitFor(() => expect(regroup.working).toBe(true));

    // Pressed too early, it undoes the merge and not what came before.
    const undoing = culling.undo();
    finish();
    await Promise.all([merging, undoing]);
    expect(regroup.working).toBe(false);
    expect(library.groups).toEqual(start);
    expect(library.photos[6]!.flag).toBe("unflagged");
    expect(culling.canUndo).toBe(true);
    expect(api.assignSeries).toHaveBeenCalledTimes(1);
  });

  it("reports a failure and records nothing", async () => {
    const { api, selection, culling, regroup } = setup();
    api.mergeSeries.mockRejectedValueOnce(new Error("busy"));
    selection.clickRange(0, 5);
    await regroup.mergeSelected();
    expect(regroup.error).toBe("busy");
    expect(regroup.notice).toBeNull();
    expect(culling.canUndo).toBe(false);
  });
});

describe("Regroup joining", () => {
  /** Photo ids of the series, the photo joined, and what is merged. */
  it.each<
    [string, number[][], number, "ascending" | "descending", number[] | null]
  >([
    [
      "the series before it",
      [
        [1, 2],
        [3, 4],
      ],
      3,
      "ascending",
      [2, 3],
    ],
    ["a single photo before it", [[1], [2, 3]], 2, "ascending", [1, 2]],
    ["its series, when alone", [[1, 2], [3]], 3, "ascending", [2, 3]],
    [
      "the series below, newest first",
      [
        [3, 4],
        [1, 2],
      ],
      3,
      "descending",
      [1, 3],
    ],
    ["a single photo below", [[3], [1]], 3, "descending", [1, 3]],
    ["nothing before the first", [[1, 2], [3]], 1, "ascending", null],
    ["nothing after the oldest", [[3], [1, 2]], 1, "descending", null],
    ["nothing inside its series", [[1, 2], [3]], 2, "ascending", null],
  ])("joins a photo to %s", async (_name, groups, id, order, merged) => {
    const { library, api, regroup } = setup(groups);
    library.timeOrder = order;
    const index = library.photos.findIndex((p) => p.id === id);
    await regroup.join(library.photos[index]!, index);
    if (merged) expect(api.mergeSeries).toHaveBeenCalledWith(merged);
    else {
      expect(api.mergeSeries).not.toHaveBeenCalled();
      expect(regroup.hint).toMatch(/\w/);
    }
  });

  it("joins a whole series by the photo that stands for it", async () => {
    const { library, api, regroup } = setup([
      [1, 2],
      [3, 4],
    ]);
    await regroup.join(library.photos[3]!, 3, true);
    expect(api.mergeSeries).toHaveBeenCalledWith([2, 4]);
  });

  it("needs the photos in the order they were taken", async () => {
    const { library, api, regroup } = setup();
    library.timeOrder = null;
    await regroup.join(library.photos[4]!, 4);
    expect(api.mergeSeries).not.toHaveBeenCalled();
    expect(regroup.hint).toMatch(/Sort/);
  });
});

describe("Regroup and the current photo", () => {
  it("goes to it again after a change and its undo", async () => {
    const { selection, culling, goTo, regroup } = setup();
    selection.click(2);
    await regroup.split(3);
    expect(goTo).toHaveBeenLastCalledWith(3);
    // As it was: the first photo of the new series.
    expect(selection.focus).toBe(2);
    await culling.undo();
    expect(goTo).toHaveBeenCalledTimes(2);
  });

  it("is the one in the loupe, also from inside a stack", async () => {
    const { library, cursor, goTo, regroup } = setup();
    cursor.open(0, library.photos[2]!);
    await regroup.split(3);
    expect(goTo).toHaveBeenCalledWith(3);
  });

  it("leaves it to the user who moved on meanwhile, or has none", async () => {
    const { api, selection, goTo, regroup } = setup();
    await regroup.mergeWith(4, "previous");
    selection.click(2);
    api.splitSeries.mockImplementationOnce(async () => {
      selection.click(3);
      return { series: [], before: [{ photo_id: 1, group: 1 }], after: [] };
    });
    await regroup.split(3);
    expect(goTo).not.toHaveBeenCalled();
  });
});

describe("Regroup splitting", () => {
  it("shows both halves and names their best photos", async () => {
    const { api, library, expand, regroup } = setup();

    await regroup.split(3);

    expect(api.splitSeries).toHaveBeenCalledWith(3, 3);
    expect(library.groups).toEqual([[1, 2], [3, 4], [5, 6], [7], [8]]);
    // The parts of a series shown in full stay so.
    expect(expand).toHaveBeenCalledWith([1, 3], expect.arrayContaining([1]));
    expect(regroup.notice).toBe(
      "Split in two: 2 photos (best: 2.jpg) and 2 photos (best: 4.jpg).",
    );
  });

  it("splits before a photo, which may leave a single one", async () => {
    const { regroup } = setup();
    await regroup.split(2);
    expect(regroup.notice).toBe(
      "Split in two: 1.jpg on its own and 3 photos (best: 4.jpg).",
    );
  });

  it("asks for the names of photos hidden by a filter", async () => {
    const { api, library, regroup } = setup();
    library.refresh.mockImplementationOnce(async () => {
      library.photos = [];
    });
    await regroup.split(3);
    expect(api.queryPhotos).toHaveBeenCalledWith({
      photo_ids: [2, 4],
      limit: 2,
    });
    expect(regroup.notice).toContain("hidden-4.jpg");
  });
});

describe("Regroup and undo", () => {
  it("undoes and redoes merges, splits and decisions in order", async () => {
    const { library, selection, culling, regroup } = setup();
    const start = structuredClone(library.groups);

    selection.clickRange(0, 5);
    await regroup.mergeSelected();
    await culling.flag([0], "pick");
    await regroup.split(4);
    const end = structuredClone(library.groups);
    expect(end).toEqual([[1, 2, 3], [4, 5, 6], [7], [8]]);

    await culling.undo();
    expect(library.groups).toEqual([[1, 2, 3, 4, 5, 6], [7], [8]]);
    expect(regroup.notice).toBeNull();
    await culling.undo();
    await culling.undo();
    expect(library.groups).toEqual(start);
    expect(culling.canUndo).toBe(false);

    await culling.redo();
    await culling.redo();
    await culling.redo();
    expect(library.groups).toEqual(end);
    expect(culling.canRedo).toBe(false);
  });

  it("records going back to the automatic grouping", async () => {
    const { api, culling, regroup } = setup();
    await regroup.reset(1);
    expect(api.resetSeries).toHaveBeenCalledWith(1);
    expect(regroup.notice).toBe("Back to automatic grouping.");
    expect(culling.canUndo).toBe(true);
  });

  it("records nothing when nothing changed", async () => {
    const { api, culling, regroup } = setup();
    api.resetSeries.mockResolvedValueOnce({
      series: [],
      before: [],
      after: [],
    });
    await regroup.reset(1);
    expect(culling.canUndo).toBe(false);
    expect(regroup.notice).toBeNull();
    expect(regroup.error).toBeNull();
    expect(regroup.working).toBe(false);
  });

  it("keeps an undo that failed", async () => {
    const { api, culling, regroup } = setup();
    await regroup.split(2);
    api.assignSeries.mockRejectedValueOnce(new Error("busy"));
    await culling.undo();
    expect(culling.error).toBe("busy");
    expect(culling.canUndo).toBe(true);
  });
});
