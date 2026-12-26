import { describe, expect, it, vi } from "vitest";
import type { PhotoSummary } from "../api";
import { Culling } from "./culling.svelte";
import { LibraryCursor } from "./library-cursor.svelte";
import { libraryKey, type KeyScope } from "./library-keys";
import { LibraryViews } from "./library-views.svelte";
import { Selection } from "./selection.svelte";

function setup(count = 5) {
  const list = {
    photos: Array.from(
      { length: count },
      (_, i) => ({ id: i + 1, flag: "unflagged", rating: 0 }) as PhotoSummary,
    ),
    total: count,
    ensureLoaded: async () => {},
  };
  const selection = new Selection();
  const cursor = new LibraryCursor(list, selection, { photoSeries: vi.fn() });
  const setDecisions = vi.fn(async () => []);
  const culling = new Culling({ setDecisions }, list);
  const scope = {
    cursor,
    selection,
    culling,
    series: { key: vi.fn((key: string) => "abc".includes(key)) },
    regroup: { mergeSelected: vi.fn(), dismiss: vi.fn(), said: false },
    cut: { split: vi.fn(), join: vi.fn() },
    views: new LibraryViews(),
    layout: undefined,
    firstVisible: 2,
    focusSearch: vi.fn(),
  };
  const press = (key: string, init: KeyboardEventInit = {}, html = "") => {
    let target: Element = document.body;
    if (html) {
      const box = document.createElement("div");
      box.innerHTML = html;
      target = box.firstElementChild!;
    }
    const e = new KeyboardEvent("keydown", { key, ...init });
    Object.defineProperty(e, "target", { value: target });
    return libraryKey(e, scope as unknown as KeyScope);
  };
  return { ...scope, press, setDecisions };
}

const ctrl = { ctrlKey: true };

describe("libraryKey", () => {
  it.each<[string, string, string, KeyboardEventInit, boolean]>([
    ["Ctrl+A on a checkbox", "a", "<input type='checkbox'>", ctrl, true],
    ["Ctrl+A in a menu", "a", "<select></select>", ctrl, true],
    ["Ctrl+A in a text field", "a", "<input>", ctrl, false],
    ["a letter in a text field", "p", "<input>", {}, false],
    ["Space on a checkbox", " ", "<input type='checkbox'>", {}, false],
    ["Space on a button", " ", "<button></button>", {}, true],
    ["Ctrl+Z in a text field", "z", "<input>", ctrl, false],
    ["Ctrl+C", "c", "", ctrl, false],
    ["Alt+M", "m", "", { altKey: true }, false],
    ["an unknown key", "q", "", {}, false],
  ])("%s: used %s", (_name, key, html, init, used) => {
    expect(setup().press(key, init, html)).toBe(used);
  });

  it.each([" ", "v"])(
    "opens the first visible photo with '%s', else the focused one",
    (key) => {
      const { press, cursor, selection } = setup();
      press(key);
      expect(cursor.loupe).toBe(2);
      cursor.loupe = null;
      selection.click(4);
      press(key);
      expect(cursor.loupe).toBe(4);
    },
  );

  it.each([" ", "v"])("does not open again while '%s' is held down", (key) => {
    const { press, cursor } = setup();
    // Still used: the page must not scroll.
    expect(press(key, { repeat: true })).toBe(true);
    expect(cursor.loupe).toBeNull();
  });

  it("leaves the grid's keys alone in the loupe", () => {
    const { press, cursor, selection, regroup } = setup();
    cursor.open(1);
    // Used, so that the text of the page does not get selected.
    expect(press("a", ctrl)).toBe(true);
    expect(selection.size).toBe(1);
    for (const key of [" ", "Enter", "m", "Escape", "ArrowRight"])
      expect(press(key)).toBe(false);
    expect(regroup.mergeSelected).not.toHaveBeenCalled();
  });

  it("merges, decides, and clears with Escape", async () => {
    const { press, selection, regroup, setDecisions } = setup();
    press("a", ctrl);
    press("M");
    expect(regroup.mergeSelected).toHaveBeenCalledOnce();
    press("x");
    await vi.waitFor(() => expect(setDecisions).toHaveBeenCalledOnce());
    expect(press("Escape")).toBe(true);
    expect(selection.size).toBe(0);
    expect(regroup.dismiss).toHaveBeenCalled();
  });

  it.each([
    [{ key: "2" }, "series"],
    [{ key: "3" }, "calendar"],
    [{ key: "4" }, "projects"],
    // Where digits need Shift.
    [{ key: "é", code: "Digit2" }, "series"],
    [{ key: "5" }, "photos"],
  ])("shows a view with Ctrl and %o", (key, view) => {
    const { press, views, culling } = setup();
    const rate = vi.spyOn(culling, "ratePhotos");
    expect(press(key.key, { ...key, ...ctrl }, "<input>")).toBe(
      view !== "photos",
    );
    expect(views.current).toBe(view);
    expect(rate).not.toHaveBeenCalled();
  });

  it("leaves plain digits to the ratings, and the views alone in the loupe", async () => {
    const { press, views, cursor, setDecisions } = setup();
    cursor.open(1);
    expect(press("2", ctrl)).toBe(false);
    expect(press("2")).toBe(true);
    expect(views.current).toBe("photos");
    await vi.waitFor(() => expect(setDecisions).toHaveBeenCalledOnce());
  });

  it("splits and joins with S and J, once per press, also in the loupe", () => {
    const { press, cut, cursor, series } = setup();
    expect(press("s")).toBe(true);
    expect(press("s", { repeat: true })).toBe(true);
    cursor.open(1);
    expect(press("J")).toBe(true);
    expect(cut.split).toHaveBeenCalledOnce();
    expect(cut.join).toHaveBeenCalledOnce();
    // With Shift they are about poses.
    press("S", { shiftKey: true });
    expect(series.key).toHaveBeenCalledExactlyOnceWith("S", true);
    expect(cut.split).toHaveBeenCalledOnce();
  });

  it("does nothing to the photos while an overview is shown", () => {
    const { press, views, selection, culling, focusSearch } = setup();
    const undo = vi.spyOn(culling, "undo").mockResolvedValue();
    selection.click(1);
    views.show("calendar");
    for (const key of ["p", "3", "s", "m", " ", "Enter", "ArrowRight", "c"])
      expect(press(key)).toBe(false);
    // Used, so that the text of the page does not get selected.
    expect(press("a", ctrl)).toBe(true);
    expect(selection.size).toBe(1);
    // A change of a project can be undone there.
    expect(press("z", ctrl)).toBe(true);
    expect(undo).toHaveBeenCalledOnce();
    expect(press("/")).toBe(true);
    expect(focusSearch).toHaveBeenCalledOnce();
  });

  it("leaves an opened day with Escape, after clearing the selection", () => {
    const { press, views, selection, regroup } = setup();
    views.openDay("2026-10-12");
    selection.click(1);
    press("Escape");
    expect(selection.size).toBe(0);
    regroup.said = true;
    press("Escape");
    expect(regroup.dismiss).toHaveBeenCalledTimes(2);
    expect(views.day).toBe("2026-10-12");
    regroup.said = false;
    expect(press("Escape")).toBe(true);
    expect(views.browsing).toBe(false);
  });
});
