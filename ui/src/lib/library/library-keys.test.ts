import { describe, expect, it, vi } from "vitest";
import type { PhotoSummary } from "../api";
import { Culling } from "./culling.svelte";
import { LibraryCursor } from "./library-cursor.svelte";
import { libraryKey, type KeyScope } from "./library-keys";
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
    series: { key: vi.fn((key: string) => "abcsj".includes(key)) },
    regroup: { mergeSelected: vi.fn(), dismiss: vi.fn() },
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
});
