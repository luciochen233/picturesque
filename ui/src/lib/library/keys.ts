import type { PhotoSummary } from "../api";

type Flag = PhotoSummary["flag"];

/** Where a key is pressed: arrows navigate the grid, but not up and down
 * in the loupe or compare, where they pick and reject instead. */
export type KeyView = "grid" | "loupe" | "compare";

const LETTERS: Record<string, Flag> = {
  p: "pick",
  x: "reject",
  u: "unflagged",
};

const ARROWS: Record<string, Flag> = {
  ArrowUp: "pick",
  ArrowDown: "reject",
};

/** The flag a key sets, if any (`key` is `KeyboardEvent.key`). */
export function flagForKey(key: string, view: KeyView): Flag | undefined {
  const letter = LETTERS[key.toLowerCase()];
  if (letter) return letter;
  return view === "grid" ? undefined : ARROWS[key];
}

/** Input types that are not typed into. */
const NOT_TYPED = [
  "button",
  "checkbox",
  "color",
  "file",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
];

/** The form field a key was pressed in, which gets its keys. */
export function fieldOf(target: EventTarget | null): Element | null {
  return target instanceof Element
    ? target.closest("input, select, textarea, [contenteditable]")
    : null;
}

/** Whether the field a key was pressed in holds text, where Ctrl/Cmd+A
 * selects that text. */
export function typesText(target: EventTarget | null): boolean {
  const field = fieldOf(target);
  if (!field || field instanceof HTMLSelectElement) return false;
  return !(field instanceof HTMLInputElement && NOT_TYPED.includes(field.type));
}
