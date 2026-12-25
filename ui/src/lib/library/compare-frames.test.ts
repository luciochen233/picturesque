import { describe, expect, it, vi } from "vitest";
import { AHEAD, FramePool, frameWindow } from "./compare-frames.svelte";

const range = (n: number) => Array.from({ length: n }, (_, k) => k);

describe("frameWindow", () => {
  it("keeps the neighbours of the candidate, around either end", () => {
    expect(frameWindow([10, 11, 12, 13], 1, false)).toEqual([11, 12, 10]);
    expect(frameWindow([10, 11, 12, 13], 0, false)).toEqual([10, 11, 13]);
    expect(frameWindow([10, 11, 12, 13], 3, false)).toEqual([13, 10, 12]);
    expect(frameWindow([10, 11], 0, false)).toEqual([10, 11]);
    expect(frameWindow([10], 0, false)).toEqual([10]);
    expect(frameWindow([], -1, false)).toEqual([]);
  });

  it("looks ahead while flipping through, starting over at the end", () => {
    const ids = range(100);
    expect(frameWindow(ids, 97, true)).toEqual([97, 98, 99, 0, 1, 2, 96]);
    for (const i of ids)
      expect(frameWindow(ids, i, true)).toHaveLength(AHEAD + 2);
    // A short series stays decoded as a whole.
    expect(frameWindow([5, 6, 7], 2, true).sort()).toEqual([5, 6, 7]);
  });
});

describe("FramePool", () => {
  it("reuses slots and never moves a photo that stays", () => {
    const pool = new FramePool();
    pool.want([1, 2, 3]);
    expect(pool.slots).toEqual([1, 2, 3]);
    pool.want([2, 3, 4]);
    expect(pool.slots).toEqual([4, 2, 3]);
    const before = pool.slots;
    pool.want([4, 3, 2]);
    expect(pool.slots).toBe(before);
  });

  it("stays bounded over a long series", () => {
    const pool = new FramePool();
    const ids = range(150);
    for (let step = 0; step < 400; step++) {
      const i = step % ids.length;
      pool.want(frameWindow(ids, i, true));
      expect(pool.slots).toContain(i);
      expect(pool.slots.length).toBeLessThanOrEqual(AHEAD + 2);
    }
    pool.want([3]);
    expect(pool.slots.filter((id) => id !== null)).toEqual([3]);
  });

  it("is ready only while a decoded photo is in its slot", () => {
    const settled = vi.fn();
    const pool = new FramePool(settled);
    pool.want([1, 2]);
    expect(pool.isReady(1)).toBe(false);
    pool.settle(1, true);
    expect(pool.isReady(1)).toBe(true);
    expect(settled).toHaveBeenCalledTimes(1);
    // Its slot goes to another photo: it has to be decoded again.
    pool.want([2, 3]);
    expect(pool.isReady(1)).toBe(false);
    pool.settle(1, true);
    expect(pool.isReady(1)).toBe(false);
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it("remembers photos that fail until they load after all", () => {
    const pool = new FramePool();
    pool.want([1, 2]);
    pool.settle(1, false);
    pool.want([2]);
    expect(pool.isBroken(1)).toBe(true);
    pool.want([1]);
    pool.settle(1, true);
    expect(pool.isBroken(1)).toBe(false);
    expect(pool.isReady(1)).toBe(true);
  });
});
