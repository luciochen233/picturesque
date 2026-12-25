import { beforeEach, describe, expect, it, vi } from "vitest";
import { PaneGestures, WheelSwipe } from "./compare-gestures";

/** Total steps of a series of wheel movements, one every `ms`. */
function swipe(deltas: number[], ms = 16, s = new WheelSwipe(), start = 0) {
  return deltas.reduce((n, dx, k) => n + s.move(dx, start + k * ms), 0);
}

/** What macOS sends for a quick flick: a short push, then long inertia. */
const FLICK = [1, 4, 11, 24, 38, 52, 61, 58, 55, 50, 46, 42, 39, 36, 33, 30];
const INERTIA = Array.from({ length: 60 }, (_, k) => 28 * 0.93 ** k);

describe("WheelSwipe", () => {
  it("counts a flick as one step, inertia included", () => {
    for (const ms of [8, 16]) {
      expect(swipe([...FLICK, ...INERTIA], ms)).toBe(1);
      expect(
        swipe(
          [...FLICK, ...INERTIA].map((d) => -d),
          ms,
        ),
      ).toBe(-1);
    }
  });

  it("moves several steps on a long, steady swipe", () => {
    const steps = swipe(Array.from({ length: 60 }, () => 20));
    expect(steps).toBeGreaterThanOrEqual(5);
    expect(steps).toBeLessThanOrEqual(10);
  });

  it("ignores a touch that hardly moves", () => {
    expect(swipe([1, 2, 3, 2, 1])).toBe(0);
  });

  it("counts a second flick during the inertia of the first", () => {
    const s = new WheelSwipe();
    const first = [...FLICK, ...INERTIA.slice(0, 15)];
    expect(swipe(first, 16, s)).toBe(1);
    expect(swipe(FLICK.slice(3), 16, s, first.length * 16)).toBe(1);
  });

  it("turns around at once and starts over after a pause", () => {
    const s = new WheelSwipe();
    expect(swipe([20, 20], 16, s)).toBe(1);
    expect(swipe([-20, -20], 16, s, 200)).toBe(-1);
    expect(swipe([-20, -20], 16, s, 1000)).toBe(-1);
  });
});

describe("PaneGestures", () => {
  const host = { zoomed: false, pan: vi.fn(), step: vi.fn(), tap: vi.fn() };
  let time = 0;
  let pane: PaneGestures;

  beforeEach(() => {
    vi.clearAllMocks();
    host.zoomed = false;
    time = 0;
    pane = new PaneGestures(host, () => (time += 16));
  });

  it("tells a click from a drag", () => {
    pane.down(100, 100);
    pane.move(102, 101);
    pane.up();
    expect(host.tap).toHaveBeenCalledTimes(1);
    pane.down(100, 100);
    pane.move(110, 100);
    pane.up();
    expect(host.tap).toHaveBeenCalledTimes(1);
    expect(host.step).not.toHaveBeenCalled();
  });

  it("steps through the candidates when dragged while fitted", () => {
    pane.down(500, 100);
    for (let x = 490; x >= 310; x -= 10) pane.move(x, 100);
    expect(host.step.mock.calls).toEqual([[1], [1]]);
    for (let x = 320; x <= 480; x += 10) pane.move(x, 100);
    expect(host.step.mock.calls.slice(2)).toEqual([[-1]]);
    pane.up();
    pane.move(0, 0);
    expect(host.step).toHaveBeenCalledTimes(3);
    expect(host.pan).not.toHaveBeenCalled();
  });

  it("pans when dragged or scrolled while zoomed", () => {
    host.zoomed = true;
    pane.down(100, 100);
    pane.move(90, 120);
    pane.move(80, 120);
    pane.up();
    expect(host.pan.mock.calls).toEqual([
      [-10, 20],
      [-10, 0],
    ]);
    pane.wheel({ deltaX: 5, deltaY: 1, deltaMode: 1 });
    expect(host.pan).toHaveBeenLastCalledWith(-80, -16);
    expect(host.step).not.toHaveBeenCalled();
  });

  it("steps on a sideways swipe only", () => {
    const wheel = (deltaX: number, deltaY: number) =>
      pane.wheel({ deltaX, deltaY, deltaMode: 0 });
    for (let k = 0; k < 10; k++) wheel(5, 40);
    expect(host.step).not.toHaveBeenCalled();
    wheel(20, 2);
    wheel(20, 2);
    expect(host.step.mock.calls).toEqual([[1]]);
  });
});
