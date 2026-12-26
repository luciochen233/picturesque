import { t } from "../i18n";
import type { Culling, Decided } from "./culling.svelte";
import { fieldOf, flagForKey, typesText } from "./keys";
import type { Layout } from "./layout";
import type { LibraryCursor } from "./library-cursor.svelte";
import type { Regroup } from "./regroup.svelte";
import type { Selection } from "./selection.svelte";
import type { SeriesActions } from "./series-actions.svelte";

/** What the library's keys act on. */
export interface KeyScope {
  cursor: LibraryCursor;
  selection: Selection;
  culling: Culling;
  series: SeriesActions;
  regroup: Regroup;
  layout: Layout | undefined;
  /** Index of the first photo on screen. */
  firstVisible: number;
  focusSearch(): void;
}

/** Applies a decision to the selected photos (or the one in the loupe),
 * and says so when it could not be. */
export async function decide(
  { cursor, culling }: Pick<KeyScope, "cursor" | "culling">,
  change: (photos: Decided[]) => Promise<unknown>,
  next: boolean,
): Promise<void> {
  if (!(await cursor.decide((at) => change(cursor.photosAt(at)), next)))
    culling.error = t("library.selectionChanged");
}

/** Undo, redo, picks, rejects and ratings. */
function cull(e: KeyboardEvent, scope: KeyScope): boolean {
  const { culling, cursor } = scope;
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  if (mod && key === "z") {
    void (e.shiftKey ? culling.redo() : culling.undo());
    return true;
  }
  if (mod && key === "y") {
    void culling.redo();
    return true;
  }
  if (mod || e.altKey) return false;
  const inLoupe = cursor.loupe !== null;
  // Shift moves on after the decision; in the loupe, so does Auto-advance.
  const next = e.shiftKey || (inLoupe && cursor.autoAdvance);
  const flag = flagForKey(e.key, inLoupe ? "loupe" : "grid");
  if (flag) {
    void decide(scope, (photos) => culling.flagPhotos(photos, flag), next);
    return true;
  }
  if (/^[0-5]$/.test(e.key)) {
    const rating = Number(e.key);
    void decide(scope, (photos) => culling.ratePhotos(photos, rating), next);
    return true;
  }
  return false;
}

/** Whether a key was pressed on a button reached with the Tab key, other
 * than a photo: Enter then presses the button. */
const onButton = (target: EventTarget | null): boolean =>
  target instanceof Element &&
  target.matches("button:not(.tile):focus-visible");

/** The keys of the timeline itself (not of the loupe above it). */
function browse(e: KeyboardEvent, scope: KeyScope): boolean {
  const { cursor, selection, regroup } = scope;
  switch (e.key) {
    case "/":
      scope.focusSearch();
      return true;
    case " ":
    case "v":
    case "V":
      // Held down, it must not open and close the loupe in turns.
      if (!e.repeat) cursor.open(selection.focus ?? scope.firstVisible);
      return true;
    case "Enter":
      if (selection.focus === null || onButton(e.target)) return false;
      cursor.open(selection.focus);
      return true;
    case "m":
    case "M":
      void regroup.mergeSelected();
      return true;
    case "Escape":
      regroup.dismiss();
  }
  return cursor.navigate(e.key, e.shiftKey, scope.layout);
}

/**
 * Handles a key pressed in the library; returns whether it was used. Keys
 * in form fields are theirs, except Ctrl/Cmd+A where there is no text to
 * select.
 */
export function libraryKey(e: KeyboardEvent, scope: KeyScope): boolean {
  const mod = e.ctrlKey || e.metaKey;
  const inLoupe = scope.cursor.loupe !== null;
  if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "a") {
    if (typesText(e.target)) return false;
    // Also in the loupe, where the page's text must not get selected.
    if (!inLoupe) void scope.cursor.selectAll();
    return true;
  }
  if (fieldOf(e.target)) return false;
  if (cull(e, scope)) return true;
  if (mod || e.altKey) return false;
  return scope.series.key(e.key, e.shiftKey) || (!inLoupe && browse(e, scope));
}
