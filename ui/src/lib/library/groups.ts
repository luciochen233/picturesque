/**
 * The timeline as runs of photos that belong together (`photo_groups`),
 * with where each run starts in the photo list.
 */

import type { PhotoGroup } from "../api";
import type { Section } from "./layout";

/** A run of the timeline and the index of its first photo. */
export interface GroupRun {
  group: PhotoGroup;
  start: number;
}

/**
 * The runs with their places, or `null` when they do not add up to the day
 * sections: the counts were read a moment apart, and a layout from them
 * would put photos in the wrong place.
 */
export function groupRuns(
  groups: readonly PhotoGroup[],
  sections: readonly Section[],
): GroupRun[] | null {
  const runs: GroupRun[] = [];
  let next = 0;
  for (const section of sections) {
    const end = section.start + section.count;
    let start = section.start;
    while (start < end) {
      const group = groups[next++];
      if (!group) return null;
      if (group.count === 0) continue;
      if (group.day !== section.day || start + group.count > end) return null;
      runs.push({ group, start });
      start += group.count;
    }
  }
  return groups.slice(next).some((g) => g.count > 0) ? null : runs;
}

/** Index of the first of `items` for which `past` holds, which must hold for
 * all after it too (binary search); `items.length` when there is none. */
export function firstWhere<T>(
  items: readonly T[],
  past: (item: T) => boolean,
): number {
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (past(items[mid]!)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** The run photo `index` is in. */
export function runAt(
  runs: readonly GroupRun[] | null,
  index: number,
): GroupRun | undefined {
  if (!runs || index < 0) return undefined;
  return runs[firstWhere(runs, (r) => r.start + r.group.count > index)];
}

/** The run of a series. */
export function runOf(
  runs: readonly GroupRun[] | null,
  seriesId: number | null,
): GroupRun | undefined {
  if (seriesId === null) return undefined;
  return runs?.find((r) => r.group.series_id === seriesId);
}

/** Whether a run is drawn as a card of its own: a series showing two or
 * more photos. Single photos and stacked covers flow on together. */
export function isCard(run: GroupRun): boolean {
  return run.group.series_id !== null && run.group.count >= 2;
}
