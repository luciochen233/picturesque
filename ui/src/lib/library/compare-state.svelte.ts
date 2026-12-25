import {
  CENTRE,
  clamp,
  reach,
  type Point,
  type Size,
} from "./compare-geometry";

/** `duel`: the pick and one candidate. `four`: the pick and three. */
export type CompareLayout = "duel" | "four";

/** Candidates on screen in the four-up layout. */
const WINDOW = 3;

/**
 * The compare view's state: the pinned pick, the candidate compared with
 * it (any other photo), the layout, which of the two the keys act on, and
 * the zoom shared by every pane.
 */
export class CompareState {
  pickId = $state<number | undefined>();
  /** The active candidate; none when there is only one photo. */
  candidateId = $state<number | undefined>();
  layout = $state<CompareLayout>("duel");
  /** Whether panes show photos at 100%. */
  zoomed = $state(false);
  /** The point of the photos at the centre of every zoomed pane. */
  center = $state<Point>(CENTRE);
  /** Size of a pane's picture area (every pane has the same). */
  pane = $state<Size>({ width: 0, height: 0 });
  /** The keys act on the pick instead of the candidate. */
  private onPick = $state(false);
  /** Index of the first candidate on screen in the four-up layout. */
  private start = $state(0);

  /** Every photo but the pick, in order. */
  readonly candidates: number[] = $derived.by(() =>
    this.ids.filter((id) => id !== this.pickId),
  );
  /** Index of the active candidate in `candidates`, or -1. */
  readonly index: number = $derived(
    this.candidateId === undefined
      ? -1
      : this.candidates.indexOf(this.candidateId),
  );

  constructor(
    readonly ids: readonly number[],
    pickId?: number,
    activeId?: number,
  ) {
    this.pickId =
      pickId !== undefined && ids.includes(pickId) ? pickId : ids[0];
    const wanted = this.candidates.indexOf(activeId ?? -1);
    this.moveTo(Math.max(0, wanted));
  }

  get activePane(): "pick" | "candidate" {
    return this.onPick || this.candidateId === undefined ? "pick" : "candidate";
  }

  /** The photo the keys act on. */
  get activeId(): number | undefined {
    return this.activePane === "pick" ? this.pickId : this.candidateId;
  }

  /** Candidates on screen in the four-up layout, in order. */
  get visible(): number[] {
    return this.candidates.slice(this.start, this.start + WINDOW);
  }

  /** Makes a photo the candidate; the pick only becomes the active pane. */
  select(id: number): void {
    if (id === this.pickId) {
      this.onPick = true;
      return;
    }
    const index = this.candidates.indexOf(id);
    if (index >= 0) this.moveTo(index);
  }

  /** Shows the candidate at `index` (the nearest one there is). */
  moveTo(index: number): void {
    this.onPick = false;
    const last = this.candidates.length - 1;
    this.candidateId = this.candidates[clamp(index, 0, Math.max(0, last))];
    this.follow();
  }

  /** Moves by `delta` candidates, starting over at either end. */
  move(delta: number): void {
    const n = this.candidates.length;
    if (n > 0) this.moveTo((((this.index + delta) % n) + n) % n);
  }

  /** The next candidate that passes `usable`, starting over after the last;
   * `undefined` when there is no other. */
  following(usable: (id: number) => boolean = () => true): number | undefined {
    const n = this.candidates.length;
    for (let k = 1; k < n; k++) {
      const id = this.candidates[(this.index + k) % n]!;
      if (usable(id)) return id;
    }
    return undefined;
  }

  /**
   * Makes the candidate the pick. The old pick becomes a candidate, and
   * the comparison goes on with the photo after the new pick (the old pick
   * when nothing else follows). Returns both, or `undefined` without a
   * candidate.
   */
  promote(): { pickId: number; oldPickId: number } | undefined {
    const pickId = this.candidateId;
    const oldPickId = this.pickId;
    if (pickId === undefined || oldPickId === undefined) return undefined;
    const next = this.ids
      .slice(this.ids.indexOf(pickId) + 1)
      .find((id) => id !== oldPickId);
    this.pickId = pickId;
    this.moveTo(this.candidates.indexOf(next ?? oldPickId));
    return { pickId, oldPickId };
  }

  toggleLayout(): void {
    this.layout = this.layout === "duel" ? "four" : "duel";
  }

  /** Zooms to 100% around `at`, or back to fitted. */
  toggleZoom(at: Point = CENTRE, photos: readonly Size[] = []): void {
    if (!this.zoomed) this.center = this.within(at, photos);
    this.zoomed = !this.zoomed;
  }

  /** Moves the zoomed view by a fraction of the photo, up to the edge of
   * the `photos` on screen. */
  pan(dx: number, dy: number, photos: readonly Size[] = []): void {
    const { x, y } = this.center;
    this.center = this.within({ x: x + dx, y: y + dy }, photos);
  }

  /** Stops at the photos' edges, so panning back responds at once. */
  private within(at: Point, photos: readonly Size[]): Point {
    const edges = photos.map((photo) => reach(this.pane, photo));
    const x = edges.length ? Math.min(...edges.map((e) => e.x)) : 0;
    const y = edges.length ? Math.min(...edges.map((e) => e.y)) : 0;
    return { x: clamp(at.x, x, 1 - x), y: clamp(at.y, y, 1 - y) };
  }

  /** Scrolls the four-up window so the candidate is on screen, filling it. */
  private follow(): void {
    let start = this.start;
    if (this.index < start) start = this.index;
    if (this.index >= start + WINDOW) start = this.index - WINDOW + 1;
    this.start = clamp(start, 0, Math.max(0, this.candidates.length - WINDOW));
  }
}
