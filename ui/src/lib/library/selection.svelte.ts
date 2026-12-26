import { readonlySet } from "./readonly-set";

/** What positions need to know of a photo to follow it. */
interface Placed {
  id: number;
  leaf_id?: number | null;
  best_in_series?: boolean;
}

/** Each photo id's position in the list. */
function positions(list: readonly { id: number }[]): Record<number, number> {
  return Object.fromEntries(list.map((p, i) => [p.id, i]));
}

/** Where the photo is that took the place of `gone` on top of its stack: the
 * best photo of the same series now, which was hidden before. */
function successor(
  gone: Placed,
  before: readonly Placed[],
  after: readonly Placed[],
): number | null {
  if (gone.leaf_id == null) return null;
  const at = after.findIndex(
    (p) => p.leaf_id === gone.leaf_id && p.best_in_series,
  );
  const known = at >= 0 && before.some((p) => p.id === after[at]!.id);
  return at < 0 || known ? null : at;
}

/**
 * Where the photo at `index` of `before` sits in `after`. A photo that left
 * the list hands its place to the new best photo of its stack; else (a
 * decided photo under a decision filter) to the next photo that stayed, or
 * to the previous one; `null` when none did. A place further down than what
 * was loaded stays, as far as there are photos (`total`).
 */
export function remapIndex(
  before: readonly Placed[],
  after: readonly Placed[],
  index: number,
  total = after.length,
): number | null {
  if (index >= before.length)
    return total > 0 ? Math.min(index, total - 1) : null;
  const where = positions(after);
  const photo = before[index];
  if (photo && where[photo.id] === undefined) {
    const at = successor(photo, before, after);
    if (at !== null) return at;
  }
  for (let i = index; i < before.length; i++) {
    const at = where[before[i]!.id];
    if (at !== undefined) return at;
  }
  for (let i = index - 1; i >= 0; i--) {
    const at = where[before[i]!.id];
    if (at !== undefined) return at;
  }
  return null;
}

/** Keys held while clicking. */
export interface ClickKeys {
  shift?: boolean;
  /** Ctrl, or Cmd on macOS. */
  toggle?: boolean;
}

/** The keys held during a click. */
export const keysOf = (e: MouseEvent): ClickKeys => ({
  shift: e.shiftKey,
  toggle: e.ctrlKey || e.metaKey,
});

/** The positions from `from` to `to`, both included. */
function* between(from: number, to: number): Iterable<number> {
  for (let i = from; i <= to; i++) yield i;
}

/**
 * Which photos are selected, by position in the timeline list. Click selects
 * one (or a whole series), Shift extends a range from the anchor, Ctrl/Cmd
 * toggles.
 */
export class Selection {
  // Replaced on every change: adding tens of thousands of photos to a
  // reactive set one by one would freeze the view.
  private chosen = $state.raw<ReadonlySet<number>>(readonlySet());
  /** The photo keyboard actions apply to (and ranges extend from). */
  focus = $state<number | null>(null);
  /** The photos clicked last, where a Shift range starts. */
  private anchor: { from: number; to: number } | null = null;
  /** The whole view is selected, also photos that are not loaded yet. */
  private all = false;
  /** Counts the user's changes (not the photos moving in the list), to
   * tell whether the selection is still the one an action started on. */
  edits = 0;

  /** Selected list indices. */
  get selected(): ReadonlySet<number> {
    return this.chosen;
  }

  has(index: number): boolean {
    return this.chosen.has(index);
  }

  /** Whether every photo from `from` to `to` is selected. */
  hasRange(from: number, to: number): boolean {
    if (this.chosen.size < to - from + 1) return false;
    for (const i of between(from, to)) if (!this.chosen.has(i)) return false;
    return true;
  }

  get size(): number {
    return this.chosen.size;
  }

  click(index: number, keys: ClickKeys = {}): void {
    this.clickRange(index, index, keys);
    this.focus = index;
  }

  /** Clicks the photos from `from` to `to` as one (a series' header). */
  clickRange(from: number, to: number, keys: ClickKeys = {}): void {
    this.edits += 1;
    this.all = false;
    if (keys.shift && this.anchor) {
      const range = between(
        Math.min(this.anchor.from, from),
        Math.max(this.anchor.to, to),
      );
      this.chosen = readonlySet(
        keys.toggle ? [...this.chosen, ...range] : range,
      );
    } else {
      if (!keys.toggle) this.chosen = readonlySet(between(from, to));
      else if (this.hasRange(from, to))
        this.chosen = readonlySet(
          [...this.chosen].filter((i) => i < from || i > to),
        );
      else this.chosen = readonlySet([...this.chosen, ...between(from, to)]);
      this.anchor = { from, to };
    }
    this.focus = from;
  }

  /** Selects exactly these photos. */
  set(indices: Iterable<number>): void {
    this.edits += 1;
    this.all = false;
    const sorted = [...indices].sort((a, b) => a - b);
    this.chosen = readonlySet(sorted);
    const first = sorted[0] ?? null;
    this.focus = first;
    this.anchor = first === null ? null : { from: first, to: first };
  }

  /** Selects the whole view of `count` photos, loaded or not. Until
   * `allLoaded`, it stays the whole view when the list changes. */
  selectAll(count: number): void {
    this.edits += 1;
    this.all = true;
    this.chosen = readonlySet(between(0, count - 1));
  }

  /** Every selected photo is loaded: from now on they are followed. */
  allLoaded(): void {
    this.all = false;
  }

  /** Moves the focus (and a single selection) to `index`, within [0, count). */
  moveTo(index: number, count: number, extend = false): void {
    if (count === 0) return;
    const clamped = Math.max(0, Math.min(count - 1, index));
    this.click(clamped, { shift: extend });
  }

  /**
   * Follows the photos to their new places after the list changed:
   * selected photos that stayed stay selected, and the focus moves with
   * its photo (or to the one that took its place). `total` counts the
   * photos of the new list, loaded or not.
   */
  remap(
    before: readonly Placed[],
    after: readonly Placed[],
    total = after.length,
  ): void {
    const where = positions(after);
    if (this.all) this.chosen = readonlySet(between(0, total - 1));
    else
      this.chosen = readonlySet(
        [...this.chosen]
          .map((i) => before[i] && where[before[i].id])
          .filter((i): i is number => i !== undefined),
      );
    const move = (i: number | null) =>
      i === null ? null : remapIndex(before, after, i, total);
    this.focus = move(this.focus);
    const from = move(this.anchor?.from ?? null);
    const to = move(this.anchor?.to ?? null);
    this.anchor =
      from === null || to === null
        ? null
        : { from: Math.min(from, to), to: Math.max(from, to) };
    if (this.focus !== null && this.chosen.size === 0)
      this.chosen = readonlySet([this.focus]);
  }

  clear(): void {
    this.edits += 1;
    this.all = false;
    this.chosen = readonlySet();
    this.focus = null;
    this.anchor = null;
  }
}
