import { describe, expect, it } from "vitest";
import {
  CENTRE,
  place,
  pointAt,
  reach,
  stripRange,
  stripScroll,
} from "./compare-geometry";

const pane = { width: 800, height: 600 };
const landscape = { width: 8000, height: 5000 };
const portrait = { width: 5000, height: 8000 };

describe("place", () => {
  it("fits a photo in the pane, centred and never enlarged", () => {
    expect(place(pane, landscape, false, CENTRE)).toEqual({
      left: 0,
      top: 50,
      width: 800,
      height: 500,
    });
    expect(place(pane, portrait, false, CENTRE)).toEqual({
      left: 213,
      top: 0,
      width: 375,
      height: 600,
    });
    expect(place(pane, { width: 8, height: 6 }, false, CENTRE)).toEqual({
      left: 396,
      top: 297,
      width: 8,
      height: 6,
    });
  });

  it("shows the same relative point of photos of any size at 100%", () => {
    const at = { x: 0.25, y: 0.75 };
    for (const photo of [landscape, portrait, { width: 4000, height: 3000 }]) {
      const p = place(pane, photo, true, at);
      expect(p.width).toBe(photo.width);
      expect(pointAt(p, pane.width / 2, pane.height / 2)).toEqual(at);
    }
  });

  it("leaves no gap at the edges, and centres what is smaller", () => {
    expect(place(pane, landscape, true, { x: 0, y: 1 })).toMatchObject({
      left: 0,
      top: 600 - 5000,
    });
    expect(
      place(pane, { width: 400, height: 3000 }, true, { x: 0, y: 0 }),
    ).toMatchObject({ left: 200, top: 0 });
  });

  it("knows how close to the edge the centre gets", () => {
    expect(reach(pane, landscape)).toEqual({ x: 0.05, y: 0.06 });
    expect(reach(pane, { width: 100, height: 100 })).toEqual({
      x: 0.5,
      y: 0.5,
    });
  });
});

describe("the filmstrip", () => {
  it("renders only the tiles around the visible part", () => {
    expect(stripRange(0, 900, 90, 200)).toEqual({ start: 0, end: 14 });
    expect(stripRange(4500, 900, 90, 200)).toEqual({ start: 46, end: 64 });
    expect(stripRange(17100, 900, 90, 200)).toEqual({ start: 186, end: 200 });
    expect(stripRange(0, 900, 90, 3)).toEqual({ start: 0, end: 3 });
  });

  it("scrolls only as far as needed to show a tile and its neighbours", () => {
    const show = (index: number, scroll: number) =>
      stripScroll(index, scroll, 900, 90, 200);
    expect(show(5, 0)).toBe(0);
    expect(show(10, 0)).toBe(10 * 90 + 90 + 135 - 900);
    expect(show(0, 5000)).toBe(0);
    expect(show(199, 0)).toBe(200 * 90 - 900);
    // Everything fits: nothing to scroll.
    expect(stripScroll(2, 0, 900, 90, 3)).toBe(0);
  });
});
