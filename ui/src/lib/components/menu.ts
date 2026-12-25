import type { IconName } from "./Icon.svelte";

/** An entry of a context menu. */
export interface MenuItem {
  /** Stable name for tests, the same in every language. */
  id: string;
  label: string;
  icon?: IconName;
  /** The key that does the same outside the menu. */
  key?: string;
  /** Draws a line above the entry. */
  separated?: boolean;
  run: () => void;
}

/** A menu to show, at a point of the window. */
export interface OpenMenu {
  x: number;
  y: number;
  /** Read out for the menu. */
  label: string;
  items: MenuItem[];
}

/** Space kept between a menu and the edge of the window. */
const MARGIN = 8;

/** Where a menu of `size` opened at `at` starts along one axis: at the
 * pointer, on its other side when it would not fit, and always inside. */
export function placeMenu(at: number, size: number, available: number): number {
  const fits = at + size + MARGIN <= available;
  const start = fits ? at : at - size;
  return Math.max(MARGIN, Math.min(start, available - size - MARGIN));
}

/** The entry a key moves to, or `null` for other keys. Up and down go
 * around the ends. */
export function moveInMenu(
  key: string,
  at: number,
  count: number,
): number | null {
  switch (key) {
    case "ArrowDown":
      return (at + 1) % count;
    case "ArrowUp":
      return at <= 0 ? count - 1 : at - 1;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/** The point a `contextmenu` event opens a menu at: the pointer, or the
 * focused element when it came from the keyboard. */
export function menuPoint(e: MouseEvent): { x: number; y: number } {
  if (e.clientX !== 0 || e.clientY !== 0) return { x: e.clientX, y: e.clientY };
  const target = e.target instanceof Element ? e.target : document.body;
  const box = target.getBoundingClientRect();
  return { x: box.left + 12, y: box.top + 12 };
}
