/**
 * Timeline layout: day sections laid out as a header row followed by rows
 * of square tiles; with groups, every series is a card on lines of its own.
 * Everything is computed from photo counts, so the whole timeline has its
 * exact height before any photo is loaded, and only rows near the viewport
 * need to be rendered.
 */

import { t } from "../i18n";
import type { PhotoSort } from "../api";
import { firstWhere, isCard, type GroupRun } from "./groups";

/** A day (or the undated photos) and where its photos start in the list. */
export interface Section {
  /** `YYYY-MM-DD`, or `null` for photos without a capture date. */
  day: string | null;
  /** Heading of a section that is not a day (sorts other than by date). */
  label?: string;
  /** Index of the section's first photo in the newest-first photo list. */
  start: number;
  count: number;
}

/** A series drawn as one card around its header and all of its rows. */
export interface Card {
  run: GroupRun;
  /** The series on the card right above, with nothing between the two. */
  above: GroupRun | null;
  top: number;
  height: number;
}

interface Placed {
  top: number;
  height: number;
  /** The photos in the row; for a header, where the next ones start. */
  start: number;
  end: number;
}

export type Row = Placed &
  (
    | { kind: "header"; section: Section }
    /** The header of a series' card. */
    | { kind: "group"; card: Card }
    /** Photos; `card` is `null` for those that flow on together. */
    | { kind: "tiles"; section: Section; card: Card | null }
  );

export interface Metrics {
  /** Usable width of the grid. */
  width: number;
  /** Smallest tile edge; tiles grow to fill the width. */
  minTile: number;
  gap: number;
  headerHeight: number;
}

/** Series to draw as cards, and the size of what surrounds their tiles. */
export interface Grouping {
  runs: readonly GroupRun[];
  /** Height of a card's header. */
  headerHeight: number;
  /** Space between a card and whatever comes before and after it. */
  gap: number;
  /** Space between a card's edge and its tiles. */
  pad: number;
}

export interface Layout {
  rows: Row[];
  height: number;
  columns: number;
  tile: number;
  /** How far tiles start from the left edge (inside cards or not, so that
   * columns line up). */
  inset: number;
}

/** Heading of the single section of sorts that do not group by day. */
const UNGROUPED: Partial<
  Record<PhotoSort, "timeline.imported" | "timeline.quality">
> = {
  imported_desc: "timeline.imported",
  quality_desc: "timeline.quality",
};

/**
 * Sections in the order `query_photos` returns photos: days newest first
 * (oldest first for `captured_asc`), then the undated photos. Sorts that
 * are not by date get one section.
 */
export function buildSections(
  days: { value: string; count: number }[],
  total: number,
  sort: PhotoSort = "captured_desc",
): Section[] {
  const key = UNGROUPED[sort];
  const label = key === undefined ? undefined : t(key);
  if (label !== undefined)
    return total > 0 ? [{ day: null, label, start: 0, count: total }] : [];
  const ordered = sort === "captured_asc" ? [...days].reverse() : days;
  const sections: Section[] = [];
  let start = 0;
  for (const d of ordered) {
    if (d.count > 0) sections.push({ day: d.value, start, count: d.count });
    start += d.count;
  }
  if (total > start) sections.push({ day: null, start, count: total - start });
  return sections;
}

export function computeLayout(
  sections: Section[],
  m: Metrics,
  grouping: Grouping | null = null,
): Layout {
  const inset = grouping?.pad ?? 0;
  const width = m.width - 2 * inset;
  const columns = Math.max(
    1,
    Math.floor((width + m.gap) / (m.minTile + m.gap)),
  );
  const tile = Math.max(1, (width - m.gap * (columns - 1)) / columns);
  const rows: Row[] = [];
  let top = 0;

  /** Rows of the photos [from, to); ends below the last row's gap. */
  function tiles(
    section: Section,
    from: number,
    to: number,
    card: Card | null,
  ) {
    const height = tile + m.gap;
    for (let start = from; start < to; start += columns) {
      const end = Math.min(to, start + columns);
      rows.push({ kind: "tiles", section, card, top, height, start, end });
      top += height;
    }
  }

  function card(
    section: Section,
    run: GroupRun,
    above: GroupRun | null,
    g: Grouping,
  ) {
    const { start } = run;
    const box: Card = { run, above, top, height: 0 };
    const height = g.headerHeight;
    rows.push({ kind: "group", card: box, top, height, start, end: start });
    top += height;
    tiles(section, start, start + run.group.count, box);
    top += g.pad - m.gap;
    box.height = top - box.top;
    top += g.gap;
  }

  let next = 0;
  for (const section of sections) {
    const { start } = section;
    const height = m.headerHeight;
    rows.push({ kind: "header", section, top, height, start, end: start });
    top += height;
    const end = start + section.count;
    // Photos not in a card are laid out together once a card (or the end
    // of the day) follows.
    let loose = start;
    let above: GroupRun | null = null;
    for (const runs = grouping?.runs ?? []; next < runs.length; next++) {
      const run = runs[next]!;
      if (run.start >= end) break;
      if (!grouping || !isCard(run)) continue;
      if (loose < run.start) {
        tiles(section, loose, run.start, null);
        top += grouping.gap - m.gap;
        above = null;
      }
      card(section, run, above, grouping);
      loose = run.start + run.group.count;
      above = run;
    }
    tiles(section, loose, end, null);
  }
  return { rows, height: top, columns, tile, inset };
}

/** Rows overlapping [scrollTop - overscan, scrollTop + viewport + overscan]. */
export function visibleRows(
  rows: Row[],
  scrollTop: number,
  viewport: number,
  overscan: number,
): Row[] {
  const from = scrollTop - overscan;
  const to = scrollTop + viewport + overscan;
  const out: Row[] = [];
  let i = firstWhere(rows, (r) => r.top + r.height > from);
  for (; i < rows.length && rows[i]!.top < to; i++) out.push(rows[i]!);
  return out;
}

/** The cards the given rows belong to, each once. */
export function cardsOf(rows: Row[]): Card[] {
  const cards: Card[] = [];
  for (const row of rows)
    if (row.kind !== "header" && row.card && row.card !== cards.at(-1))
      cards.push(row.card);
  return cards;
}

/** Position in `rows` of the row of tiles with photo `index`, or -1. */
function rowOf(rows: Row[], index: number): number {
  // Header rows hold no photos: they end where the next photo starts.
  const at = firstWhere(rows, (r) => r.end > index);
  const row = rows[at];
  return row?.kind === "tiles" && index >= row.start ? at : -1;
}

/** Top of the row containing photo `index`, for scrolling it into view. */
export function rowTopOf(rows: Row[], index: number): number | null {
  return rows[rowOf(rows, index)]?.top ?? null;
}

export type Direction = "left" | "right" | "up" | "down";

/**
 * The photo next to `index` in the laid-out timeline. Up and down go to the
 * same column of the previous or next row of tiles (across headers),
 * or the last tile of a shorter row. Returns `index` at the edges.
 */
export function neighbour(
  rows: Row[],
  index: number,
  direction: Direction,
  total: number,
): number {
  if (direction === "left") return Math.max(0, index - 1);
  if (direction === "right") return Math.min(total - 1, index + 1);
  const at = rowOf(rows, index);
  if (at === -1) return index;
  const step = direction === "up" ? -1 : 1;
  let to = at + step;
  while (rows[to] && rows[to]!.kind !== "tiles") to += step;
  const target = rows[to];
  if (!target) return index;
  const column = index - rows[at]!.start;
  return Math.min(target.start + column, target.end - 1);
}

/** A frame drawn around consecutive tiles of one series within a row. */
export interface SeriesSegment {
  seriesId: number;
  /** Index of the segment's first photo. */
  first: number;
  /** Offset of the first tile from the row's left edge. */
  left: number;
  width: number;
  /** The series continues on the previous / next row. */
  openStart: boolean;
  openEnd: boolean;
}

/**
 * Runs of consecutive photos of the same series in the row [start, end).
 * `seriesOf(i)` is the series id of photo i (`null` when in no series or
 * not loaded yet).
 */
export function seriesSegments(
  start: number,
  end: number,
  seriesOf: (index: number) => number | null,
  tile: number,
  gap: number,
): SeriesSegment[] {
  const segments: SeriesSegment[] = [];
  let i = start;
  while (i < end) {
    const id = seriesOf(i);
    let j = i + 1;
    if (id !== null) while (j < end && seriesOf(j) === id) j++;
    if (id !== null) {
      const count = j - i;
      segments.push({
        seriesId: id,
        first: i,
        left: (i - start) * (tile + gap),
        width: count * tile + (count - 1) * gap,
        openStart: i === start && i > 0 && seriesOf(i - 1) === id,
        openEnd: j === end && seriesOf(j) === id,
      });
    }
    i = j;
  }
  return segments;
}
