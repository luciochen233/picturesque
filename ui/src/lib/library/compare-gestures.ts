/** What a gesture on a pane does. */
export interface GestureHost {
  /** Zoomed panes pan; fitted ones step through the candidates. */
  readonly zoomed: boolean;
  /** Drags the photo by CSS pixels (right and down are positive). */
  pan(dx: number, dy: number): void;
  step(delta: 1 | -1): void;
  /** A click without dragging. */
  tap(): void;
}

/** A pointer that moves less than this many pixels is a click. */
const CLICK_SLOP = 4;
/** Pixels to drag before the first step, and for each one after it. */
const DRAG_FIRST = 40;
const DRAG_STEP = 80;

/** The same for a two-finger swipe. */
const SWIPE_FIRST = 30;
const SWIPE_STEP = 110;
/** No event for this long (ms): the next one starts a new swipe. */
const SWIPE_GAP = 160;
/** After a step, movement does not count for this long (ms). */
const SWIPE_REST = 100;
/** This many events in a row that slow down are inertia. */
const COASTING = 4;
/** Pixels per line, for mice that scroll by lines. */
const LINE = 16;

/**
 * Turns the wheel events of a two-finger swipe into steps: one per swipe
 * distance. A trackpad goes on sending events after the fingers have left
 * it, slower and slower; those do not count, so a flick is one step.
 */
export class WheelSwipe {
  private last = -Infinity;
  private stepped = -Infinity;
  private direction = 0;
  private distance = 0;
  private needed = SWIPE_FIRST;
  private speed = 0;
  private peak = 0;
  private slowing = 0;

  /** Adds a horizontal movement; returns the step it completes, if any. */
  move(dx: number, now: number): 1 | -1 | 0 {
    if (dx === 0) return 0;
    const direction = Math.sign(dx) as 1 | -1;
    const speed = Math.abs(dx);
    const pushed = this.slowing >= COASTING && speed > this.speed * 1.4 + 4;
    if (now - this.last > SWIPE_GAP || direction !== this.direction || pushed)
      this.begin(direction);
    this.last = now;

    this.peak = Math.max(this.peak, speed);
    if (speed > this.speed) this.slowing = 0;
    else if (speed < this.peak * 0.9) this.slowing++;
    this.speed = speed;
    if (this.slowing >= COASTING || now - this.stepped < SWIPE_REST) return 0;

    this.distance += speed;
    if (this.distance < this.needed) return 0;
    this.distance = 0;
    this.needed = SWIPE_STEP;
    this.stepped = now;
    return direction;
  }

  private begin(direction: 1 | -1) {
    this.direction = direction;
    this.distance = 0;
    this.needed = SWIPE_FIRST;
    this.speed = 0;
    this.peak = 0;
    this.slowing = 0;
  }
}

/** The parts of a `WheelEvent` a pane uses. */
export type WheelMove = Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode">;

/** Dragging, swiping and clicking on one pane. */
export class PaneGestures {
  private readonly swipe = new WheelSwipe();
  private drag: {
    x: number;
    y: number;
    moved: boolean;
    needed: number;
  } | null = null;

  constructor(
    private readonly host: GestureHost,
    private readonly now: () => number = () => performance.now(),
  ) {}

  down(x: number, y: number): void {
    this.drag = { x, y, moved: false, needed: DRAG_FIRST };
  }

  move(x: number, y: number): void {
    const drag = this.drag;
    if (!drag) return;
    const dx = x - drag.x;
    const dy = y - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) <= CLICK_SLOP) return;
    drag.moved = true;
    if (this.host.zoomed) {
      drag.x = x;
      drag.y = y;
      this.host.pan(dx, dy);
    } else if (Math.abs(dx) >= drag.needed) {
      drag.x = x;
      drag.needed = DRAG_STEP;
      // Pulling the photo to the left brings in the next one.
      this.host.step(dx < 0 ? 1 : -1);
    }
  }

  up(): void {
    if (this.drag && !this.drag.moved) this.host.tap();
    this.drag = null;
  }

  cancel(): void {
    this.drag = null;
  }

  wheel(e: WheelMove): void {
    const unit = e.deltaMode === 0 ? 1 : LINE;
    const dx = e.deltaX * unit;
    const dy = e.deltaY * unit;
    if (this.host.zoomed) this.host.pan(-dx, -dy);
    else if (Math.abs(dx) > Math.abs(dy)) {
      const step = this.swipe.move(dx, this.now());
      if (step !== 0) this.host.step(step);
    }
  }
}
