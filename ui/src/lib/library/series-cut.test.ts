import { describe, expect, it, vi } from "vitest";
import type { PhotoSummary } from "../api";
import { LibraryCursor } from "./library-cursor.svelte";
import type { Regroup } from "./regroup.svelte";
import { Selection } from "./selection.svelte";
import { cutProblem, SeriesCut } from "./series-cut.svelte";

const photo = (id: number, series_id: number | null) =>
  ({ id, series_id }) as PhotoSummary;

/** Series 1 (photos 1–3) and 4 (4, 5), and photo 6 in none. */
function setup(view = { stacked: false, expanded: new Set<number>() }) {
  const photos = [1, 1, 1, 4, 4, null].map((s, i) => photo(i + 1, s));
  const list = { photos, total: 6, ensureLoaded: async () => {} };
  const selection = new Selection();
  const cursor = new LibraryCursor(list, selection, { photoSeries: vi.fn() });
  const regroup = {
    split: vi.fn(async () => {}),
    join: vi.fn(async () => {}),
    explain: vi.fn(),
  };
  const cut = new SeriesCut(
    list,
    selection,
    cursor,
    view,
    regroup as unknown as Regroup,
  );
  return { photos, selection, cursor, regroup, cut };
}

describe("cutProblem", () => {
  const whole = { stacked: false, expanded: new Set<number>() };
  const stacked = { stacked: true, expanded: new Set([4]) };
  it.each([
    ["no photo", undefined, whole, "group.cut.none"],
    ["a photo in no series", photo(6, null), whole, "group.cut.alone"],
    ["the first of its series", photo(1, 1), whole, "group.cut.first"],
    ["a later one", photo(2, 1), whole, null],
    ["a stack", photo(2, 1), stacked, "group.cut.stacked"],
    ["one of an expanded series", photo(5, 4), stacked, null],
  ])("%s", (_name, target, view, problem) => {
    expect(cutProblem(target, view)).toBe(problem);
  });
});

describe("SeriesCut", () => {
  it("splits right before the focused photo", async () => {
    const { selection, regroup, cut } = setup();
    selection.clickRange(0, 2);
    selection.focus = 1;
    expect(cut.blocked()).toBeNull();
    await cut.split();
    expect(regroup.split).toHaveBeenCalledWith(2);
  });

  it("says what is missing instead", async () => {
    const { selection, regroup, cut } = setup();
    expect(cut.blocked()).toBe(
      "Select the photo that should start the new series",
    );
    await cut.split();
    selection.click(0);
    await cut.split();
    expect(regroup.split).not.toHaveBeenCalled();
    expect(regroup.explain.mock.calls).toEqual([
      ["Select the photo that should start the new series"],
      [expect.stringMatching(/already starts/)],
    ]);
  });

  it("blocks the button of every other series", () => {
    const { selection, cut } = setup();
    selection.click(1);
    expect(cut.blocked(1)).toBeNull();
    expect(cut.blocked(4)).toMatch(/^Select the photo/);
    selection.click(0);
    expect(cut.blocked(1)).toMatch(/already starts/);
  });

  it("shows the line only while a split is aimed at and possible", () => {
    const { selection, cut } = setup();
    selection.click(1);
    expect(cut.line).toBeNull();
    cut.aimed = true;
    expect(cut.line).toBe(1);
    selection.click(3);
    expect(cut.line).toBeNull();
    selection.click(4);
    expect(cut.line).toBe(4);
  });

  it("takes the photo in the loupe for itself, also one of a stack", async () => {
    const { photos, cursor, regroup, cut } = setup({
      stacked: true,
      expanded: new Set(),
    });
    cursor.open(2);
    await cut.split();
    expect(regroup.split).toHaveBeenLastCalledWith(3);
    cursor.open(2, photos[1]);
    await cut.split();
    expect(regroup.split).toHaveBeenLastCalledWith(2);
  });

  it("joins the current photo, or the series a stack stands for", async () => {
    const { photos, selection, regroup, cut } = setup({
      stacked: true,
      expanded: new Set([4]),
    });
    await cut.join();
    expect(regroup.join).not.toHaveBeenCalled();
    expect(regroup.explain).toHaveBeenCalledOnce();
    selection.click(2);
    await cut.join();
    expect(regroup.join).toHaveBeenLastCalledWith(photos[2], 2, true);
    selection.click(3);
    await cut.join();
    expect(regroup.join).toHaveBeenLastCalledWith(photos[3], 3, false);
  });
});
