import { describe, expect, it, vi } from "vitest";
import type { PhotoSummary } from "../api";
import type { GroupRun } from "./groups";
import { stackOf, Stacks } from "./stack";

const photo = (over: Partial<PhotoSummary> = {}) =>
  ({
    series_id: 1,
    series_size: 9,
    leaf_size: 9,
    stack_size: 9,
    ...over,
  }) as PhotoSummary;
const none = new Set<number>();
const open = new Set([1]);

describe("stackOf", () => {
  it("counts every photo of a series stacked as a whole", () => {
    expect(stackOf(photo(), true, none)).toEqual({
      count: 9,
      of: 9,
      total: 9,
      expanded: false,
    });
  });

  it("counts only what is behind the tile when leaves are stacked", () => {
    const leaf = { leaf_size: 4, stack_size: 4 };
    expect(stackOf(photo(leaf), true, none)).toEqual({
      count: 4,
      of: 4,
      total: 9,
      expanded: false,
    });
    // Alone in its leaf: nothing is hidden behind it.
    const alone = { leaf_size: 1, stack_size: 1 };
    expect(stackOf(photo(alone), true, none)).toBeNull();
  });

  it("counts only the photos that match the filters", () => {
    const stack = stackOf(photo({ stack_size: 3 }), true, none);
    expect(stack).toMatchObject({ count: 3, of: 9 });
    // Only one matches: there is nothing to show behind it.
    expect(stackOf(photo({ stack_size: 1 }), true, none)).toBeNull();
  });

  it("is on the best match of an expanded series, to stack it again", () => {
    expect(stackOf(photo(), true, open)?.expanded).toBe(true);
    // Also when the filters hide the best photo of all.
    const match = { stack_size: 3, best_in_series: false };
    expect(stackOf(photo(match), true, open)?.expanded).toBe(true);
    expect(stackOf(photo({ stack_size: 0 }), true, open)).toBeNull();
  });

  it("is absent without stacking and outside series", () => {
    expect(stackOf(photo(), false, none)).toBeNull();
    expect(
      stackOf(photo({ series_id: null, stack_size: 0 }), true, none),
    ).toBeNull();
  });
});

describe("Stacks", () => {
  /** Series 1 (photos 1–3, best 2) stacked, and photo 9. */
  function setup() {
    const row = (id: number, series: number | null) =>
      ({ id, series_id: series, leaf_id: series }) as PhotoSummary;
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
      expanded,
      toggleExpanded: (id: number) =>
        void (expanded.delete(id) || expanded.add(id)),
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

  it("finds a photo inside its stack, which stays one", async () => {
    const { stacks, list, view, whole } = setup();
    expect(await stacks.place(whole[2]!)).toEqual({
      index: 0,
      inside: whole[2],
    });
    expect(await stacks.place(whole[1]!)).toEqual({ index: 0, inside: null });
    expect(view.expanded.size).toBe(0);
    expect(list.photos).toHaveLength(2);
    expect(list.ensureLoaded).not.toHaveBeenCalled();
  });

  it("finds a photo by its id, loading it only when it is not shown", async () => {
    const { stacks, whole } = setup();
    const load = vi.fn(
      async (id: number) => whole.find((p) => p.id === id) ?? null,
    );
    expect(await stacks.find(9, load)).toEqual({ index: 1, inside: null });
    expect(load).not.toHaveBeenCalled();
    expect(await stacks.find(3, load)).toEqual({ index: 0, inside: whole[2] });
    expect(await stacks.find(42, load)).toBeNull();
  });

  it.each([
    ["without stacking", { stacked: false }],
    ["in a series shown in full", { expanded: new Set([1]) }],
  ])("loads a photo further down %s", async (_name, view) => {
    const { stacks, list, view: filters, whole } = setup();
    Object.assign(filters, view);
    list.runs = [{ start: 0, group: { series_id: 1, count: 3 } } as GroupRun];
    list.ensureLoaded.mockImplementation(async () => {
      list.photos = whole;
    });
    expect(await stacks.place(whole[2]!)).toEqual({ index: 2, inside: null });
    expect(list.ensureLoaded).toHaveBeenCalledWith(2);
  });

  it("loads no more than the photo's day without series", async () => {
    const { stacks, list, whole } = setup();
    const day = (day: string, start: number, count: number) => ({
      day,
      start,
      count,
    });
    const sections = [day("2026-10-12", 0, 40), day("2026-10-11", 40, 5)];
    Object.assign(list, { total: 900, sections });
    const single = { ...whole[3]!, id: 77, day: "2026-10-11" };
    await stacks.place(single);
    expect(list.ensureLoaded).toHaveBeenCalledWith(44);
    await stacks.place({ ...single, day: null });
    expect(list.ensureLoaded).toHaveBeenLastCalledWith(899);
  });

  it("gives up on a photo the filters hide with its stack", async () => {
    const { stacks } = setup();
    const hidden = { id: 7, series_id: 5, leaf_id: 5 } as PhotoSummary;
    expect(await stacks.place(hidden)).toBeNull();
    const single = { id: 8, series_id: null, leaf_id: null } as PhotoSummary;
    expect(await stacks.place(single)).toBeNull();
  });
});
