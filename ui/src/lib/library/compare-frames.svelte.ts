import { untrack } from "svelte";
import { SvelteSet } from "svelte/reactivity";

/** Frames decoded ahead of the one shown while flipping through: half a
 * second at the highest speed. */
export const AHEAD = 5;

/**
 * The photos a pane keeps decoded around the candidate at `index`: its
 * neighbours, or while flipping through, those coming up (starting over
 * after the last). At most `AHEAD` + 2 previews of about 11 MB each,
 * however long the series.
 */
export function frameWindow(
  candidates: readonly number[],
  index: number,
  flipping: boolean,
): number[] {
  const n = candidates.length;
  if (index < 0 || index >= n) return [];
  const offsets = flipping
    ? [...Array.from({ length: AHEAD + 1 }, (_, k) => k), -1]
    : [0, 1, -1];
  return offsets
    .map((k) => (flipping ? (index + k + n) % n : index + k))
    .filter((i, k, at) => i >= 0 && i < n && at.indexOf(i) === k)
    .map((i) => candidates[i]!);
}

/**
 * A pane's stack of images. Every slot is an element that stays in the
 * page; a slot whose photo is no longer wanted takes the next one, hidden
 * below the photo shown until it has been decoded. Showing another photo
 * then only changes which slot is on top.
 */
export class FramePool {
  /** The photo in each slot. */
  slots = $state.raw<readonly (number | null)[]>([]);
  private readonly decoded = new SvelteSet<number>();
  private readonly broken = new SvelteSet<number>();

  /** `onsettled` runs when a photo has been decoded or has failed. */
  constructor(private readonly onsettled: () => void = () => {}) {}

  /** Keeps exactly these photos in the slots, moving none of those that
   * are already there. */
  want(ids: readonly number[]): void {
    untrack(() => {
      const slots = this.slots.map((id) =>
        id !== null && ids.includes(id) ? id : null,
      );
      for (const id of this.slots)
        if (id !== null && !ids.includes(id)) this.decoded.delete(id);
      for (const id of ids) {
        if (slots.includes(id)) continue;
        const free = slots.indexOf(null);
        if (free < 0) slots.push(id);
        else slots[free] = id;
      }
      while (slots.at(-1) === null) slots.pop();
      if (
        slots.length !== this.slots.length ||
        slots.some((id, k) => id !== this.slots[k])
      )
        this.slots = slots;
    });
  }

  /** A slot's photo has been decoded, or cannot be shown. */
  settle(id: number, ok: boolean): void {
    if (!this.slots.includes(id)) return;
    if (ok) {
      this.broken.delete(id);
      this.decoded.add(id);
    } else this.broken.add(id);
    this.onsettled();
  }

  /** Whether the photo can be shown at once. */
  isReady(id: number): boolean {
    return this.decoded.has(id);
  }

  /** Whether the photo failed to load; remembered when it leaves its slot,
   * so flipping through does not wait for it again. */
  isBroken(id: number): boolean {
    return this.broken.has(id);
  }
}
