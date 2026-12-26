import type { DecisionView, PhotoSummary } from "../api";
import { runOf, type GroupRun } from "./groups";
import { neighbour, type Direction, type Layout } from "./layout";
import { readonlySet } from "./readonly-set";
import { nextToReview, type AdvanceApi } from "./series-advance";
import { remapIndex, type ClickKeys, type Selection } from "./selection.svelte";

/** The timeline as the cursor reads it (the library store). */
export interface CursorList {
  readonly photos: PhotoSummary[];
  readonly total: number;
  /** The series in the timeline, when it shows them. */
  readonly runs?: readonly GroupRun[] | null;
  ensureLoaded(index: number): Promise<void>;
}

/** Where the auto-advance choice is kept between runs. */
export const AUTO_ADVANCE_KEY = "picturesque.autoAdvance";

const ARROWS: Partial<Record<string, Direction>> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

/**
 * Where the library's keys act: the photo open in the loupe, else the
 * selection. Moves through the grid with the arrow keys and on to the
 * next photo after a decision.
 */
export class LibraryCursor {
  private opened = $state<number | null>(null);
  /** The photo the loupe shows from inside the stack at `loupe`, instead of
   * the one on top. */
  private hidden = $state.raw<PhotoSummary | null>(null);
  private advanceAfterDecision = $state(false);

  constructor(
    private readonly list: CursorList,
    private readonly selection: Selection,
    private readonly api: AdvanceApi,
    private readonly storage: Storage | null = null,
  ) {
    try {
      this.advanceAfterDecision = storage?.getItem(AUTO_ADVANCE_KEY) === "true";
    } catch {
      // A convenience only.
    }
  }

  /** Index of the photo (or stack) open in the loupe. */
  get loupe(): number | null {
    return this.opened;
  }

  set loupe(index: number | null) {
    this.opened = index;
    this.hidden = null;
  }

  get inside(): PhotoSummary | null {
    return this.hidden;
  }

  /** In the loupe, move to the next photo after every decision; kept. */
  get autoAdvance(): boolean {
    return this.advanceAfterDecision;
  }

  set autoAdvance(on: boolean) {
    this.advanceAfterDecision = on;
    try {
      this.storage?.setItem(AUTO_ADVANCE_KEY, String(on));
    } catch {
      // A convenience only.
    }
  }

  /** The photos a key applies to: the loupe photo, else the selection,
   * else the focused photo. */
  targets(): number[] {
    if (this.loupe !== null) return [this.loupe];
    if (this.selection.size > 0) return [...this.selection.selected];
    return this.selection.focus === null ? [] : [this.selection.focus];
  }

  /** The first target and its photo, when it is loaded. */
  target(): { index: number; photo: PhotoSummary } | null {
    const [index] = this.targets();
    if (index === undefined) return null;
    const photo = this.hidden ?? this.list.photos[index];
    return photo ? { index, photo } : null;
  }

  /** The loaded photos at `targets`: what a decision is for. */
  photosAt(targets: number[]): PhotoSummary[] {
    if (this.hidden) return [this.hidden];
    return targets
      .map((i) => this.list.photos[i])
      .filter((p): p is PhotoSummary => !!p);
  }

  /** Shows decisions on the photo from inside a stack: the list, which
   * culling keeps current, does not have it. */
  decided(decisions: readonly DecisionView[]): void {
    const photo = this.hidden;
    const now = decisions.find((d) => d.photo_id === photo?.id);
    if (photo && now)
      this.hidden = { ...photo, flag: now.flag, rating: now.rating };
  }

  /** The targets once all of them are loaded; `null` when the selection
   * was changed while waiting: the action was not meant for the new one. */
  async loadedTargets(): Promise<number[] | null> {
    const { edits } = this.selection;
    const inLoupe = this.loupe !== null;
    if (!this.areLoaded()) await this.list.ensureLoaded(this.lastTarget());
    const same =
      edits === this.selection.edits && inLoupe === (this.loupe !== null);
    return same ? this.targets() : null;
  }

  private lastTarget(): number {
    return this.targets().reduce((last, i) => Math.max(last, i), -1);
  }

  private areLoaded(): boolean {
    return this.lastTarget() < this.list.photos.length;
  }

  /** Applies a decision to every target, also those not loaded yet, and
   * then moves on when `next`. False when the selection was changed before
   * they were loaded, and nothing was decided. */
  async decide(
    change: (targets: number[]) => Promise<unknown>,
    next: boolean,
  ): Promise<boolean> {
    // Loaded targets are decided at once, before the next key.
    const targets = this.areLoaded()
      ? this.targets()
      : await this.loadedTargets();
    if (!targets) return false;
    void change(targets);
    if (next) void this.advance();
    return true;
  }

  /** Selects every photo of the view, and loads the rest of them. */
  async selectAll(): Promise<void> {
    const { total } = this.list;
    if (total === 0) return;
    this.selection.selectAll(total);
    const { edits } = this.selection;
    await this.list.ensureLoaded(total - 1);
    if (edits === this.selection.edits) this.selection.allLoaded();
  }

  /** Selects all photos of a run (a click on its header), loading them
   * first: a refresh follows only loaded photos. */
  async selectRun(run: GroupRun, keys: ClickKeys = {}): Promise<void> {
    let last = run.start + run.group.count - 1;
    if (last >= this.list.photos.length) {
      await this.list.ensureLoaded(last);
      const now = runOf(this.list.runs ?? null, run.group.series_id);
      if (!now) return;
      run = now;
      last = run.start + run.group.count - 1;
    }
    this.selection.clickRange(run.start, last, keys);
  }

  /** Selects the photos of a series, or of `photoIds` when the timeline
   * does not show the series together. */
  async selectSeries(
    seriesId: number | null,
    photoIds: readonly number[],
  ): Promise<void> {
    const run = runOf(this.list.runs ?? null, seriesId);
    if (run) return this.selectRun(run);
    const ids = readonlySet(photoIds);
    const found = this.list.photos.flatMap((p, i) => (ids.has(p.id) ? i : []));
    if (found.length > 0) this.selection.set(found);
  }

  /** Opens the photo at `index` in the loupe, or one from `inside` the
   * stack there. Several selected photos stay selected when it is one of
   * them. */
  open(index: number, inside: PhotoSummary | null = null): void {
    if (this.selection.size > 1 && this.selection.has(index))
      this.selection.focus = index;
    else this.selection.click(index);
    this.loupe = index;
    this.hidden = inside;
  }

  /** A refresh replaced the list: the selection and the loupe follow
   * their photos; the loupe closes when its photo left. */
  remap(before: PhotoSummary[], after: PhotoSummary[]): void {
    this.selection.remap(before, after, this.list.total);
    if (this.opened === null) return;
    this.opened = remapIndex(before, after, this.opened, this.list.total);
    if (this.opened === null) this.hidden = null;
  }

  /** After a decision: the next photo to review in the loupe, or the next
   * tile when one photo is selected. */
  async advance(): Promise<void> {
    const total = this.list.total;
    if (this.loupe === null) {
      const focus = this.selection.focus;
      if (this.selection.size > 1 || focus === null) return;
      const to = Math.min(focus + 1, total - 1);
      void this.list.ensureLoaded(to);
      this.selection.moveTo(to, total);
      return;
    }
    const list = this.list.photos;
    const from = this.loupe;
    const fromId = list[from]?.id;
    // Series by series: a series' undecided photos best first, then on.
    const to = await nextToReview(list, from, this.api).catch(() =>
      from + 1 < total ? from + 1 : null,
    );
    // Photos are followed by id: a refresh meanwhile can drop the decided
    // photo and shift every position.
    const now = this.list.photos;
    if (to === null || this.loupe === null) return;
    // The user moved on by themselves.
    if (now[this.loupe]?.id !== fromId && now.some((p) => p.id === fromId))
      return;
    const target = list[to]?.id;
    const at = now.findIndex((p) => p.id === target);
    if (at < 0) return;
    this.loupe = at;
    this.selection.click(at);
    void this.list.ensureLoaded(at);
  }

  /** Moves through the grid with arrows, Home and End; Escape clears the
   * selection. Returns whether the key was used. */
  navigate(key: string, extend: boolean, layout: Layout | undefined): boolean {
    const total = this.list.total;
    if (total === 0) return false;
    const from = this.selection.focus ?? -1;
    const direction = ARROWS[key];
    let to: number | null = null;
    if (direction)
      to =
        from < 0
          ? 0
          : layout
            ? neighbour(layout.rows, from, direction, total)
            : from;
    else if (key === "Home") to = 0;
    else if (key === "End") to = total - 1;
    else if (key === "Escape") {
      this.selection.clear();
      return true;
    }
    if (to === null) return false;
    void this.list.ensureLoaded(to);
    this.selection.moveTo(to, total, extend);
    return true;
  }
}
