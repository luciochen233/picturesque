/** A point in a photo, 0–1 from the top left. */
export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

/** Where a photo is drawn in its pane, in CSS pixels. */
export interface Placement extends Size {
  left: number;
  top: number;
}

export const CENTRE: Point = { x: 0.5, y: 0.5 };

export const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));

/** Offset of `length` in `room` with the point `at` in the middle, without
 * leaving a gap at either end; centred when there is room to spare. */
function offset(room: number, length: number, at: number): number {
  if (length <= room) return Math.round((room - length) / 2);
  return Math.round(clamp(room / 2 - at * length, room - length, 0));
}

/**
 * Places a photo in a pane: fitted (never enlarged), or at 100% with
 * `center` in the middle. Only the photo's full size counts, so a preview
 * and the full image of a photo land on the same spot.
 */
export function place(
  pane: Size,
  photo: Size,
  zoomed: boolean,
  center: Point,
): Placement {
  const scale = zoomed
    ? 1
    : Math.min(1, pane.width / photo.width, pane.height / photo.height);
  const width = Math.max(1, Math.round(photo.width * scale));
  const height = Math.max(1, Math.round(photo.height * scale));
  return {
    left: offset(pane.width, width, center.x),
    top: offset(pane.height, height, center.y),
    width,
    height,
  };
}

/** The point of the photo at a position in the pane. */
export function pointAt(place: Placement, x: number, y: number): Point {
  return {
    x: clamp((x - place.left) / place.width, 0, 1),
    y: clamp((y - place.top) / place.height, 0, 1),
  };
}

/** How close to a photo's edge the centre of a pane at 100% gets (0–0.5). */
export function reach(pane: Size, photo: Size): Point {
  return {
    x: Math.min(0.5, pane.width / 2 / photo.width),
    y: Math.min(0.5, pane.height / 2 / photo.height),
  };
}

/** The tiles of a strip that are on screen (plus `spare` on each side), as
 * a half-open range. */
export function stripRange(
  scroll: number,
  width: number,
  pitch: number,
  count: number,
  spare = 4,
): { start: number; end: number } {
  const start = clamp(Math.floor(scroll / pitch) - spare, 0, count);
  const end = clamp(Math.ceil((scroll + width) / pitch) + spare, start, count);
  return { start, end };
}

/** Scroll position that shows tile `index` and a bit of its neighbours,
 * moving as little as possible. */
export function stripScroll(
  index: number,
  scroll: number,
  width: number,
  pitch: number,
  count: number,
): number {
  const margin = Math.min(pitch * 1.5, Math.max(0, (width - pitch) / 2));
  const left = index * pitch;
  const lo = left + pitch + margin - width;
  const hi = left - margin;
  return clamp(clamp(scroll, lo, hi), 0, Math.max(0, count * pitch - width));
}
