import { beforeEach, describe, expect, it } from "vitest";
import {
  FLIP_RATE_KEY,
  FlipPlayer,
  type Clock,
  type FlipFrames,
} from "./compare-flip.svelte";

/** Time that moves only when told to; `lag` makes every timer late. */
class FakeClock implements Clock {
  time = 0;
  lag = 0;
  private timers: { at: number; run: () => void }[] = [];

  now = () => this.time;

  after(ms: number, run: () => void) {
    const timer = { at: this.time + ms + this.lag, run };
    this.timers.push(timer);
    return () => {
      this.timers = this.timers.filter((t) => t !== timer);
    };
  }

  get pending() {
    return this.timers.length;
  }

  advance(ms: number) {
    const end = this.time + ms;
    for (;;) {
      const due = this.timers
        .filter((t) => t.at <= end)
        .sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.timers = this.timers.filter((t) => t !== due);
      this.time = Math.max(this.time, due.at);
      due.run();
    }
    this.time = end;
  }
}

class Frames implements FlipFrames {
  shown: number[] = [];
  at = 0;
  notReady = new Set<number>();
  broken = new Set<number>();
  constructor(
    readonly count: number,
    private readonly clock: FakeClock,
    readonly times: number[] = [],
  ) {}
  next() {
    for (let k = 1; k < this.count; k++) {
      const id = (this.at + k) % this.count;
      if (!this.broken.has(id)) return id;
    }
    return undefined;
  }
  ready = (id: number) => !this.notReady.has(id);
  show(id: number) {
    this.at = id;
    this.shown.push(id);
    this.times.push(this.clock.time);
  }
}

let clock: FakeClock;
let frames: Frames;
let player: FlipPlayer;

function setup(count: number) {
  clock = new FakeClock();
  frames = new Frames(count, clock);
  player = new FlipPlayer(frames, null, clock);
}

beforeEach(() => {
  localStorage.clear();
  setup(4);
});

describe("FlipPlayer", () => {
  it("shows 8 frames a second, over and over, until stopped", () => {
    player.start();
    clock.advance(1000);
    expect(frames.shown).toEqual([1, 2, 3, 0, 1, 2, 3, 0]);
    expect(frames.times.slice(0, 3)).toEqual([125, 250, 375]);
    player.stop();
    clock.advance(1000);
    expect(frames.shown).toHaveLength(8);
    expect(frames.at).toBe(0);
    expect(clock.pending).toBe(0);
  });

  it("keeps the rate when timers run late", () => {
    clock.lag = 12;
    player.start();
    clock.advance(10_000);
    expect(frames.shown.length).toBeGreaterThanOrEqual(79);
    expect(frames.shown.length).toBeLessThanOrEqual(80);
  });

  it("waits for a frame that is not decoded, then goes on without a rush", () => {
    frames.notReady.add(2);
    player.start();
    clock.advance(1000);
    expect(frames.shown).toEqual([1]);
    expect(player.waiting).toBe(true);
    expect(clock.pending).toBe(0);
    // Another frame finishing does not help.
    player.poke();
    expect(frames.shown).toEqual([1]);

    frames.notReady.clear();
    player.poke();
    expect(frames.shown).toEqual([1, 2]);
    expect(player.waiting).toBe(false);
    clock.advance(124);
    expect(frames.shown).toEqual([1, 2]);
    clock.advance(1);
    expect(frames.shown).toEqual([1, 2, 3]);
  });

  it("skips a frame that turns out to be broken", () => {
    frames.notReady.add(2);
    player.start();
    clock.advance(500);
    frames.broken.add(2);
    player.poke();
    expect(frames.shown).toEqual([1, 3]);
  });

  it("does not start, or stops, when there is nothing to flip through", () => {
    setup(1);
    player.start();
    expect(player.playing).toBe(false);
    setup(3);
    player.start();
    frames.broken = new Set([1, 2]);
    clock.advance(200);
    expect(player.playing).toBe(false);
    expect(frames.shown).toEqual([]);
  });

  it("toggles, and ignores a frame that settles after stopping", () => {
    frames.notReady.add(1);
    player.toggle();
    clock.advance(200);
    player.toggle();
    expect(player.playing).toBe(false);
    frames.notReady.clear();
    player.poke();
    expect(frames.shown).toEqual([]);
  });

  it("holds while the window is hidden", () => {
    player.start();
    clock.advance(130);
    player.pause();
    clock.advance(5000);
    player.poke();
    expect(frames.shown).toEqual([1]);
    expect(player.playing).toBe(true);
    player.resume();
    clock.advance(125);
    expect(frames.shown).toEqual([1, 2]);
    // Stopping while hidden stays stopped.
    player.pause();
    player.stop();
    player.resume();
    clock.advance(1000);
    expect(frames.shown).toEqual([1, 2]);
  });

  it("changes speed while playing, within 5 to 10", () => {
    player.start();
    clock.advance(100);
    player.rate = 5;
    clock.advance(99);
    expect(frames.shown).toEqual([]);
    clock.advance(1);
    expect(frames.shown).toEqual([1]);
    player.rate = 99;
    expect(player.rate).toBe(10);
    clock.advance(100);
    expect(frames.shown).toEqual([1, 2]);
    player.rate = 0;
    expect(player.rate).toBe(5);
  });

  it("remembers the speed", () => {
    new FlipPlayer(frames, localStorage, clock).rate = 6;
    expect(localStorage.getItem(FLIP_RATE_KEY)).toBe("6");
    expect(new FlipPlayer(frames, localStorage, clock).rate).toBe(6);
    localStorage.setItem(FLIP_RATE_KEY, "fast");
    expect(new FlipPlayer(frames, localStorage, clock).rate).toBe(8);
    localStorage.removeItem(FLIP_RATE_KEY);
    expect(new FlipPlayer(frames, localStorage, clock).rate).toBe(8);
  });
});
