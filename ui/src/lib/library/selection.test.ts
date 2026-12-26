import { describe, expect, it } from "vitest";
import { Selection, remapIndex } from "./selection.svelte";

const list = (s: Selection) => [...s.selected].sort((a, b) => a - b);

describe("Selection", () => {
  it("selects one photo on a plain click", () => {
    const s = new Selection();
    s.click(3);
    s.click(5);

    expect(list(s)).toEqual([5]);
    expect(s.focus).toBe(5);
  });

  it("extends a range from the anchor with shift", () => {
    const s = new Selection();
    s.click(4);
    s.click(7, { shift: true });
    expect(list(s)).toEqual([4, 5, 6, 7]);

    s.click(2, { shift: true });
    expect(list(s)).toEqual([2, 3, 4]);
  });

  it("toggles with ctrl/cmd and adds ranges to the selection", () => {
    const s = new Selection();
    s.click(1);
    s.click(3, { toggle: true });
    s.click(1, { toggle: true });
    expect(list(s)).toEqual([3]);

    // The last ctrl/cmd-clicked photo is the anchor, as in file managers.
    s.click(5, { shift: true, toggle: true });
    expect(list(s)).toEqual([1, 2, 3, 4, 5]);
  });

  it("moves within bounds and can extend", () => {
    const s = new Selection();
    s.moveTo(-3, 10);
    expect(s.focus).toBe(0);
    s.moveTo(2, 10, true);
    expect(list(s)).toEqual([0, 1, 2]);
    s.moveTo(99, 10);
    expect(list(s)).toEqual([9]);
  });

  it("clears", () => {
    const s = new Selection();
    s.click(1);
    s.clear();

    expect(s.size).toBe(0);
    expect(s.focus).toBeNull();
  });
});

describe("selecting a series by its header", () => {
  it("selects all of its photos and focuses the first", () => {
    const s = new Selection();
    s.click(9);
    s.clickRange(2, 4);

    expect(list(s)).toEqual([2, 3, 4]);
    expect(s.focus).toBe(2);
    expect(s.hasRange(2, 4)).toBe(true);
    expect(s.hasRange(1, 3)).toBe(false);
  });

  it("adds and removes whole series with ctrl/cmd", () => {
    const s = new Selection();
    s.clickRange(0, 1);
    s.clickRange(5, 6, { toggle: true });
    expect(list(s)).toEqual([0, 1, 5, 6]);

    // Partly selected: completed first, removed only then.
    s.click(6, { toggle: true });
    s.clickRange(5, 6, { toggle: true });
    expect(list(s)).toEqual([0, 1, 5, 6]);
    s.clickRange(5, 6, { toggle: true });
    expect(list(s)).toEqual([0, 1]);
  });

  it("extends over whole series with shift, in both directions", () => {
    const s = new Selection();
    s.clickRange(4, 6);
    s.clickRange(9, 11, { shift: true });
    expect(list(s)).toEqual([4, 5, 6, 7, 8, 9, 10, 11]);
    // Back over the start: the first clicked series stays in it.
    s.clickRange(1, 2, { shift: true });
    expect(list(s)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("selects given photos", () => {
    const s = new Selection();
    s.set([7, 3]);
    expect(list(s)).toEqual([3, 7]);
    expect(s.focus).toBe(3);
    s.set([]);
    expect(s.focus).toBeNull();
  });
});

describe("selecting everything", () => {
  const photos = (n: number, from = 1) =>
    Array.from({ length: n }, (_, i) => ({ id: from + i }));

  it("covers photos that are not loaded, quickly", () => {
    const s = new Selection();
    const start = performance.now();
    s.selectAll(20_000);
    expect(performance.now() - start).toBeLessThan(100);
    expect(s.size).toBe(20_000);
    expect(s.has(19_999)).toBe(true);
    // The view does not jump to the first photo.
    expect(s.focus).toBeNull();
  });

  it("stays the whole view while the rest is loading", () => {
    const s = new Selection();
    s.selectAll(1000);
    s.remap(photos(300), photos(300), 999);
    expect(s.size).toBe(999);
  });

  it("follows the photos once they are all loaded", () => {
    const s = new Selection();
    s.selectAll(3);
    s.allLoaded();
    // A photo imported meanwhile is not selected.
    s.remap(photos(3), photos(4, 0), 4);
    expect(list(s)).toEqual([1, 2, 3]);
  });

  it("counts the user's changes, not the list's", () => {
    const s = new Selection();
    s.selectAll(3);
    const { edits } = s;
    s.allLoaded();
    s.remap(photos(3), photos(2));
    expect(s.edits).toBe(edits);
    s.click(1);
    expect(s.edits).not.toBe(edits);
    s.remap(photos(3), photos(2), 2);
    expect(list(s)).toEqual([1]);
  });
});

describe("remapping after the list changed", () => {
  const list = (...ids: number[]) => ids.map((id) => ({ id }));

  it("follows a photo to its new place", () => {
    expect(remapIndex(list(1, 2, 3, 4), list(2, 3, 4), 2)).toBe(1);
    expect(remapIndex(list(1, 2, 3, 4), list(4, 3, 2, 1), 0)).toBe(3);
  });

  it("hands a removed photo's place to the next one that stayed", () => {
    expect(remapIndex(list(1, 2, 3, 4), list(1, 3, 4), 1)).toBe(1);
    expect(remapIndex(list(1, 2, 3), list(1), 1)).toBe(0);
    expect(remapIndex(list(1, 2), list(7), 0)).toBeNull();
  });

  it("keeps a place further down than what is loaded", () => {
    // End was pressed in a timeline of 350 photos, and a refresh came first.
    const selection = new Selection();
    selection.click(349);
    selection.remap(list(1, 2, 3), list(3, 1, 2), 350);
    expect(selection.focus).toBe(349);
    expect([...selection.selected]).toEqual([349]);
    // With fewer photos by then, it is the last one.
    selection.remap(list(1, 2, 3), list(1, 2, 3), 340);
    expect(selection.focus).toBe(339);
    selection.remap(list(1, 2, 3), [], 0);
    expect(selection.focus).toBeNull();
  });

  it("stays on a stack when another photo becomes its best", () => {
    const row = (
      id: number,
      leaf_id: number | null,
      best_in_series = true,
    ) => ({ id, leaf_id, best_in_series });
    const before = [row(3, 1), row(6, 4), row(7, null)];
    expect(remapIndex(before, [row(1, 1), row(6, 4), row(7, null)], 0)).toBe(0);
    // Under a filter the next best photo is not the best of the series.
    expect(
      remapIndex(before, [row(1, 1, false), row(6, 4), row(7, null)], 0),
    ).toBe(1);
    expect(remapIndex(before, [row(1, null), row(6, 4)], 2)).toBe(1);
    // Not stacked, the new best was in the list already.
    const whole = [row(1, 1), row(2, 1, false), row(3, 1, false)];
    expect(remapIndex(whole, [row(2, 1, false), row(3, 1)], 0)).toBe(0);
  });

  it("keeps the selection and focus on their photos", () => {
    const selection = new Selection();
    selection.click(1);
    selection.click(3, { toggle: true });
    selection.remap(list(1, 2, 3, 4, 5), list(2, 4, 5));
    // 2 stays (now 0); 4 stays (now 1); focus was 4.
    expect([...selection.selected].sort()).toEqual([0, 1]);
    expect(selection.focus).toBe(1);

    // The focused photo was decided and left: the next one is focused.
    const solo = new Selection();
    solo.click(1);
    solo.remap(list(1, 2, 3), list(1, 3));
    expect(solo.focus).toBe(1);
    expect([...solo.selected]).toEqual([1]);
  });
});
