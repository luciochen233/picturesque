import { clamp } from "./compare-geometry";

/** Photos per second when flipping through. */
export const FLIP_RATE = { min: 5, max: 10, initial: 8 } as const;

/** Where the flip-through speed is kept between runs. */
export const FLIP_RATE_KEY = "picturesque.flipRate";

/** Time and timers (injectable for tests). */
export interface Clock {
  now(): number;
  /** Runs `run` after `ms`; returns a function that cancels it. */
  after(ms: number, run: () => void): () => void;
}

const REAL_CLOCK: Clock = {
  now: () => performance.now(),
  after(ms, run) {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};

/** The frames being played. */
export interface FlipFrames {
  /** The frame after the one shown; `undefined` when there is no other. */
  next(): number | undefined;
  /** Whether the frame is decoded, so showing it cannot flash. */
  ready(id: number): boolean;
  show(id: number): void;
}

/**
 * Flips through frames at a steady rate, over and over. A frame that is
 * not decoded yet holds the one before it on screen: the rate drops, but
 * nothing half-loaded is ever shown.
 */
export class FlipPlayer {
  playing = $state(false);
  /** The next frame is late: it has not been decoded yet. */
  waiting = $state(false);
  private framesPerSecond = $state<number>(FLIP_RATE.initial);
  private paused = false;
  /** When the next frame is due. */
  private due = 0;
  private cancel: (() => void) | null = null;

  constructor(
    private readonly frames: FlipFrames,
    private readonly storage: Storage | null = null,
    private readonly clock: Clock = REAL_CLOCK,
  ) {
    try {
      const saved = Number(storage?.getItem(FLIP_RATE_KEY) ?? NaN);
      if (Number.isFinite(saved)) this.framesPerSecond = inRange(saved);
    } catch {
      // A convenience only.
    }
  }

  /** Photos per second; kept between runs. */
  get rate(): number {
    return this.framesPerSecond;
  }

  set rate(value: number) {
    const before = this.period;
    this.framesPerSecond = inRange(value);
    try {
      this.storage?.setItem(FLIP_RATE_KEY, String(this.rate));
    } catch {
      // A convenience only.
    }
    if (this.cancel) this.arm(this.due - before + this.period);
  }

  private get period(): number {
    return 1000 / this.rate;
  }

  toggle(): void {
    if (this.playing) this.stop();
    else this.start();
  }

  start(): void {
    if (this.playing || this.frames.next() === undefined) return;
    this.playing = true;
    if (!this.paused) this.arm(this.clock.now() + this.period);
  }

  /** Stops on the frame shown. */
  stop(): void {
    this.disarm();
    this.playing = false;
    this.waiting = false;
  }

  /** Holds playback while the window is hidden. */
  pause(): void {
    this.paused = true;
    this.disarm();
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    if (this.playing) this.arm(this.clock.now() + this.period);
  }

  /** Call when a frame has been decoded or has failed. */
  poke(): void {
    if (this.waiting && !this.paused) this.tick();
  }

  private tick(): void {
    this.disarm();
    const id = this.frames.next();
    if (id === undefined) {
      this.stop();
      return;
    }
    this.waiting = !this.frames.ready(id);
    if (this.waiting) return;
    this.frames.show(id);
    // Timers run a little late: keep the beat, but never hurry to catch up.
    const now = this.clock.now();
    const late = now - this.due;
    this.arm((late < this.period / 4 ? this.due : now) + this.period);
  }

  private arm(due: number): void {
    this.disarm();
    this.due = due;
    this.cancel = this.clock.after(Math.max(0, due - this.clock.now()), () =>
      this.tick(),
    );
  }

  private disarm(): void {
    this.cancel?.();
    this.cancel = null;
  }
}

function inRange(rate: number): number {
  return clamp(Math.round(rate), FLIP_RATE.min, FLIP_RATE.max);
}
