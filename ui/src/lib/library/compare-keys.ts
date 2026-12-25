import type { PhotoSummary } from "../api";
import { flagForKey } from "./keys";
import { viewForKey, type PhotoView } from "./view-switch";

/** What a key does in the compare view. */
export type CompareAction =
  | {
      type:
        | "undo"
        | "redo"
        | "close"
        | "layout"
        | "zoom"
        | "flip"
        | "promote"
        | "best"
        | "first"
        | "last"
        /** The key is the view's, but does nothing now. */
        | "none";
    }
  | { type: "step" | "speed"; delta: 1 | -1 }
  | { type: "pan"; dx: number; dy: number }
  | { type: "view"; view: PhotoView }
  | { type: "flag"; flag: PhotoSummary["flag"] }
  | { type: "rate"; rating: number };

/** The parts of a `KeyboardEvent` that choose the action. */
export type KeyPress = Pick<
  KeyboardEvent,
  "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey" | "repeat"
>;

/** Part of the photo an arrow key pans by. */
const PAN = 0.1;

const PANS: Record<string, [number, number]> = {
  ArrowLeft: [-PAN, 0],
  ArrowRight: [PAN, 0],
  ArrowUp: [0, -PAN],
  ArrowDown: [0, PAN],
};

const MOVES: Record<string, CompareAction> = {
  ArrowLeft: { type: "step", delta: -1 },
  ArrowRight: { type: "step", delta: 1 },
  Home: { type: "first" },
  End: { type: "last" },
};

/** Switches: holding the key down does not repeat them. */
const SWITCHES: Record<string, CompareAction> = {
  " ": { type: "flip" },
  enter: { type: "promote" },
  escape: { type: "close" },
  l: { type: "layout" },
  z: { type: "zoom" },
  b: { type: "best" },
};

/** The action of a key press, or `undefined` for a key the view ignores. */
export function compareAction(
  e: KeyPress,
  zoomed: boolean,
): CompareAction | undefined {
  const key = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    if (key === "z") return { type: e.shiftKey ? "redo" : "undo" };
    if (key === "y") return { type: "redo" };
    return undefined;
  }
  // Some keyboards need Alt to type brackets.
  if (key === "[") return { type: "speed", delta: -1 };
  if (key === "]") return { type: "speed", delta: 1 };
  if (e.altKey) return undefined;
  const pan = PANS[e.key];
  if (e.shiftKey && zoomed && pan)
    return { type: "pan", dx: pan[0], dy: pan[1] };
  if (MOVES[e.key]) return MOVES[e.key];
  if (SWITCHES[key]) return e.repeat ? { type: "none" } : SWITCHES[key];
  const view = viewForKey(e);
  if (view) return e.repeat ? { type: "none" } : { type: "view", view };
  const flag = flagForKey(e.key, "compare");
  if (flag) return { type: "flag", flag };
  if (/^[0-5]$/.test(e.key)) return { type: "rate", rating: Number(e.key) };
  return undefined;
}

/** Whether `dialog` has the keys: no other dialog (Help) is above it. */
export function onTop(dialog: Element | undefined): boolean {
  const dialogs = document.querySelectorAll("[role=dialog][aria-modal=true]");
  return dialogs[dialogs.length - 1] === dialog;
}

/** Whether a key belongs to the form field it was pressed in. Sliders and
 * checkboxes only need the keys that change them. */
export function fieldTakes(target: EventTarget | null, key: string): boolean {
  const field =
    target instanceof Element
      ? target.closest("input, select, textarea, [contenteditable]")
      : null;
  if (!field) return false;
  const type = field instanceof HTMLInputElement ? field.type : null;
  if (type === "range") return /^(Arrow.*|Page.*|Home|End)$/.test(key);
  if (type === "checkbox") return key === " ";
  return true;
}
