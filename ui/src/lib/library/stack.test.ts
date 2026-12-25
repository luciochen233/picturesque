import { describe, expect, it, vi } from "vitest";
import type { PhotoSummary } from "../api";
import type { GroupRun } from "./groups";
import { stackOf, Stacks } from "./stack";

const photo = (over: Partial<PhotoSummary> = {}) =>
  ({
    series_id: 1,
    series_size: 9,
    leaf_size: 9,
    best_in_series: true,
    ...over,
  }) as PhotoSummary;
const none = new Set<number>();
const open = new Set([1]);

describe("stackOf", () => {
  it("counts every photo of a series stacked as a whole", () => {
    expect(stackOf(photo(), true, none)).toEqual({
      count: 9,
      total: 9,
      expanded: false,
    });
  });

  it("counts only what is behind the tile when leaves are stacked", () => {
    expect(stackOf(photo({ leaf_size: 4 }), true, none)).toEqual({
      count: 4,
      total: 9,
      expanded: false,
    });
    // Alone in its leaf: nothing is hidden behind it.
    expect(stackOf(photo({ leaf_size: 1 }), true, none)).toBeNull();
  });

  it("is on the best photo of an expanded series, to stack it again", () => {
    expect(stackOf(photo(), true, open)?.expanded).toBe(true);
    expect(stackOf(photo({ best_in_series: false }), true, open)).toBeNull();
  });

  it("is absent without stacking and outside series", () => {
    expect(stackOf(photo(), false, none)).toBeNull();
    expect(
      stackOf(photo({ series_id: null, series_size: 0 }), true, none),
    ).toBeNull();
  });
});

describe("Stacks", () => {
  /** Series 1 (photos 1–3, best 2) stacked, and photo 9. */
  function setup() {
    const row = (id: number, series_id: number | null) =>
      ({ id, series_id }) as PhotoSummary;
    const whole = [row(1, 1), row(2, 1), row(3, 1), row(9, null)];
    const covers = [row(2, 1), row(9, null)];
    const list = {
      photos: covers,
      total: 2,
      runs: null as GroupRun[] | null,
      ensureLoaded: vi.fn(async (_: number) => {}),
    };
    const expanded = new Set<number>();
    const view = {
      stacked: true,
      toggleExpanded: (id: number) =>
        void (expanded.delete(id) || expanded.add(id)),
      expand: vi.fn((ids: readonly number[]) =>
        ids.forEach((id) => expanded.add(id)),
      ),
    };
    const applied = async () => {
      list.photos = expanded.has(1) ? whole : covers;
      list.total = list.photos.length;
    };
    const stacks = new Stacks(view, list, applied);
    return { stacks, list, view, whole };
  }

  it("finds the photo again after expanding and stacking", async () => {
    const { stacks, list } = setup();
    expect(await stacks.toggle(1, 2)).toBe(1);
    expect(list.photos).toHaveLength(4);
    // Photo 3 is stacked away: its stack is meant.
    expect(await stacks.toggle(1, 3)).toBe(0);
  });

  it("reveals a stacked photo", async () => {
    const { stacks, view, whole } = setup();
    expect(await stacks.reveal(whole[2]!)).toBe(2);
    expect(view.expand).toHaveBeenCalledWith([1]);
  });

  it("finds a photo by its id, loading it only when it is not shown", async () => {
    const { stacks, whole } = setup();
    const load = vi.fn(
      async (id: number) => whole.find((p) => p.id === id) ?? null,
    );
    expect(await stacks.find(9, load)).toBe(1);
    expect(load).not.toHaveBeenCalled();
    expect(await stacks.find(3, load)).toBe(2);
    expect(await stacks.find(42, load)).toBeNull();
  });

  it("only looks up a photo that is there", async () => {
    const { stacks, list, view, whole } = setup();
    expect(await stacks.reveal(whole[1]!)).toBe(0);
    expect(view.expand).not.toHaveBeenCalled();
    expect(list.ensureLoaded).not.toHaveBeenCalled();
  });

  it("loads the photos of a series further down", async () => {
    const { stacks, list, view, whole } = setup();
    view.stacked = false;
    list.runs = [{ start: 0, group: { series_id: 1, count: 3 } } as GroupRun];
    list.ensureLoaded.mockImplementation(async () => {
      list.photos = whole;
    });
    expect(await stacks.reveal(whole[2]!)).toBe(2);
    expect(list.ensureLoaded).toHaveBeenCalledWith(2);
    expect(view.expand).not.toHaveBeenCalled();
  });

  it("gives up on a photo the filters hide", async () => {
    const { stacks } = setup();
    const hidden = { id: 7, series_id: 1 } as PhotoSummary;
    expect(await stacks.reveal(hidden)).toBeNull();
  });
});
