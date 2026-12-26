import { t } from "../i18n";
import type { Culling, Decided } from "./culling.svelte";
import { fieldOf, flagForKey, typesText } from "./keys";
import type { Layout } from "./layout";
import type { LibraryCursor } from "./library-cursor.svelte";
import {
  LIBRARY_VIEWS,
  type LibraryViewName,
  type LibraryViews,
} from "./library-views.svelte";
import type { Regroup } from "./regroup.svelte";
import type { Selection } from "./selection.svelte";
import type { SeriesActions } from "./series-actions.svelte";
import type { SeriesCut } from "./series-cut.svelte";

/** What the library's keys act on. */
export interface KeyScope {
  cursor: LibraryCursor;
  selection: Selection;
  culling: Culling;
  series: SeriesActions;
  regroup: Regroup;
  cut: SeriesCut;
  views: LibraryViews;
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
      // With nothing left to clear, out of the opened day or project.
      if (selection.size === 0 && !regroup.said && scope.views.back())
        return true;
      regroup.dismiss();
  }
  return cursor.navigate(e.key, e.shiftKey, scope.layout);
}

/** S and J: splits the series before the current photo, or joins it to the
 * photo before it. (With Shift they are about poses.) */
function cutOrJoin(e: KeyboardEvent, { cut }: KeyScope): boolean {
  const key = e.key.toLowerCase();
  if (e.shiftKey || (key !== "s" && key !== "j")) return false;
  if (!e.repeat) void (key === "s" ? cut.split() : cut.join());
  return true;
}

/** The view that Ctrl/Cmd and a digit show. Where digits need Shift, the
 * place of the key counts. */
function viewFor(e: KeyboardEvent): LibraryViewName | undefined {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return undefined;
  const digit = /^\d$/.test(e.key) ? e.key : e.code.replace("Digit", "");
  return LIBRARY_VIEWS[Number(digit) - 1];
}

/** The keys of the calendar and the projects themselves: the photos are not
 * on screen, so nothing may happen to them. */
function overview(e: KeyboardEvent, scope: KeyScope): boolean {
  if (e.ctrlKey || e.metaKey) return /^[zy]$/i.test(e.key) && cull(e, scope);
  if (e.altKey || e.key !== "/") return false;
  scope.focusSearch();
  return true;
}

/**
 * Handles a key pressed in the library; returns whether it was used. Keys
 * in form fields are theirs, except Ctrl/Cmd+A where there is no text to
 * select.
 */
export function libraryKey(e: KeyboardEvent, scope: KeyScope): boolean {
  const mod = e.ctrlKey || e.metaKey;
  const inLoupe = scope.cursor.loupe !== null;
  const { browsing } = scope.views;
  const view = inLoupe ? undefined : viewFor(e);
  if (view) {
    // Held down, it must not open and leave a day in turns.
    if (!e.repeat) scope.views.show(view);
    return true;
  }
  if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "a") {
    if (typesText(e.target)) return false;
    // Also where there are no photos to select, as in the loupe: the page's
    // text must not get selected.
    if (!inLoupe && browsing) void scope.cursor.selectAll();
    return true;
  }
  if (fieldOf(e.target)) return false;
  if (!browsing) return overview(e, scope);
  if (cull(e, scope)) return true;
  if (mod || e.altKey) return false;
  return (
    cutOrJoin(e, scope) ||
    scope.series.key(e.key, e.shiftKey) ||
    (!inLoupe && browse(e, scope))
  );
}
