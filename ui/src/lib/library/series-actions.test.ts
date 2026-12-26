import { describe, expect, it, vi } from "vitest";
import type {
  PhotoGroup,
  PhotoPage,
  PhotoQuery,
  PhotoSummary,
  SeriesEditView,
  SeriesView,
} from "../api";
import type { Step } from "./culling.svelte";
import type { GroupRun } from "./groups";
import { LibraryCursor } from "./library-cursor.svelte";
import { Selection } from "./selection.svelte";
import {
  SeriesActions,
  type Rejecter,
  type SeriesApi,
} from "./series-actions.svelte";

function photo(
  id: number,
  series: number | null = 1,
  extra: Partial<PhotoSummary> = {},
): PhotoSummary {
  return {
    id,
    flag: "unflagged",
    series_id: series,
    series_size: series === null ? 0 : 3,
    pose: null,
    best_in_series: false,
    suggested_reject: null,
    ...extra,
  } as PhotoSummary;
}

function series(ids: number[], extra: Partial<SeriesView> = {}): SeriesView {
  return {
    series_id: 1,
    photo_ids: ids,
    edit: null,
    pose_edit: null,
    ranking: ids.map((photo_id, i) => ({ photo_id, score: 1 - i / 10 })),
    ...extra,
  } as SeriesView;
}

function setup(photos = [photo(1), photo(2), photo(3)]) {
  const list = {
    photos,
    runs: null as GroupRun[] | null,
    get total() {
      return this.photos.length;
    },
    refresh: vi.fn(async () => {}),
    ensureLoaded: async () => {},
  };
  const api = {
    photoSeries: vi.fn(async () => series([3, 1, 2])),
    editSeries: vi.fn(
      async (_id: number, _edit: SeriesEditView | null, _level: string) =>
        series([1, 2, 3]),
    ),
    chooseBest: vi.fn(async () => series([1, 2, 3])),
    queryPhotos: vi.fn(
      async (q: PhotoQuery): Promise<PhotoPage> =>
        ({
          photos: (q.photo_ids ?? []).map((id) =>
            photo(id, 1, { suggested_reject: id === 2 ? "blurred" : null }),
          ),
          next_cursor: null,
        }) as unknown as PhotoPage,
    ),
  } satisfies SeriesApi;
  const steps: Step[] = [];
  const rejecter = {
    flagPhotos: vi.fn(async () => {}),
    record: (step) => void steps.push(step),
    during: () => {},
  } satisfies Rejecter;
  const selection = new Selection();
  const cursor = new LibraryCursor(list, selection, api);
  const actions = new SeriesActions(
    api,
    list,
    selection,
    cursor,
    () => rejecter,
  );
  return { list, api, rejecter, steps, selection, cursor, actions };
}

describe("SeriesActions", () => {
  it("compares the whole series with its best photo, closing the loupe", async () => {
    const { api, cursor, actions } = setup();
    // The leaf's ranking may hold fewer photos than the series.
    api.photoSeries.mockResolvedValueOnce(
      series([3, 1, 2], { photo_ids: [1, 2, 3, 4], best_photo_id: 3 }),
    );
    cursor.open(0);

    await actions.openCompare();

    expect(actions.compare).toEqual({
      ids: [1, 2, 3, 4],
      pickId: 3,
      activeId: 1,
      scores: { 3: 1, 1: 0.9, 2: 0.8 },
      ranked: [3, 1, 2, 4],
    });
    expect(actions.compareView).toBe("compare");
    expect(cursor.loupe).toBeNull();
  });

  it("opens the classic view with Shift+C and changes between the two", async () => {
    const { selection, actions } = setup();
    selection.click(0);
    actions.key("C", true);
    await vi.waitFor(() => expect(actions.compare).not.toBeNull());
    expect(actions.compareView).toBe("classic");
    const { ids, scores } = actions.compare!;

    actions.switchCompare("compare", 2, 1);
    expect(actions.compareView).toBe("compare");
    expect(actions.compare).toMatchObject({
      ids,
      scores,
      activeId: 2,
      pickId: 1,
    });
    // Without another pick, it stays.
    actions.switchCompare("classic", 3);
    expect(actions.compare).toMatchObject({ activeId: 3, pickId: 1 });
  });

  it("goes back to a compared selection from the loupe it was left for", async () => {
    const { api, cursor, selection, actions } = setup();
    selection.click(0);
    selection.click(2, { toggle: true });
    await actions.openCompare();
    actions.leaveForLoupe(2, 3);
    expect(actions.compare).toBeNull();
    expect(cursor.loupe).toBe(2);
    expect(actions.left?.ids).toEqual([1, 3]);

    await actions.openCompare();
    expect(cursor.loupe).toBeNull();
    expect(actions.compare).toMatchObject({
      ids: [1, 3],
      pickId: 3,
      activeId: 3,
    });

    // On another photo by then, its series is compared.
    actions.leaveForLoupe(0);
    cursor.loupe = 1;
    await actions.openCompare();
    expect(api.photoSeries).toHaveBeenCalledWith(2);
  });

  it("looks a series up again after the loupe", async () => {
    const { api, cursor, selection, actions } = setup();
    selection.click(0);
    await actions.openCompare();
    actions.leaveForLoupe(1);
    expect(actions.left).toBeNull();
    expect(cursor.loupe).toBe(1);
    await actions.openCompare();
    expect(api.photoSeries).toHaveBeenLastCalledWith(2);
  });

  it("goes on with the candidate a stacked series was left on", async () => {
    // Photo 3 is on top of the stack of photos 1 to 3.
    const { api, cursor, actions } = setup([photo(3), photo(9, 2)]);
    api.photoSeries.mockResolvedValue(
      series([3, 1, 2], { photo_ids: [1, 2, 3], best_photo_id: 3 }),
    );
    cursor.open(0);
    await actions.openCompare();
    actions.leaveForLoupe(0, 3, 2);
    expect(cursor.loupe).toBe(0);
    await actions.openCompare();
    expect(actions.compare).toMatchObject({ pickId: 3, activeId: 2 });

    // Another photo of the series was opened from the ribbon.
    actions.leaveForLoupe(0, 3, 2);
    cursor.open(0, photo(1));
    await actions.openCompare();
    expect(actions.compare).toMatchObject({ pickId: 3, activeId: 1 });

    // Once the loupe was closed, it starts over.
    actions.leaveForLoupe(0, 3, 2);
    actions.forget();
    await actions.openCompare();
    expect(actions.compare).toMatchObject({ pickId: 3, activeId: undefined });
  });

  it("lets the view choose the candidate when opened from the best photo", async () => {
    const { api, selection, actions } = setup();
    api.photoSeries.mockResolvedValue(series([1, 2, 3], { best_photo_id: 1 }));
    selection.click(0);
    await actions.openCompare();
    expect(actions.compare).toMatchObject({ pickId: 1, activeId: undefined });

    // Without a best photo yet, the first one is the pick.
    api.photoSeries.mockResolvedValue(series([1, 2], { best_photo_id: null }));
    await actions.compareSeries(2);
    expect(actions.compare).toMatchObject({ pickId: 1, activeId: undefined });
  });

  it.each<[string, Partial<PhotoSummary>[], number, number | undefined]>([
    ["the best one", [{ flag: "pick" }, {}, { best_in_series: true }], 3, 1],
    ["the picked one", [{}, {}, { flag: "pick" }], 3, 1],
    ["the first", [{}, {}, {}], 1, undefined],
  ])(
    "compares the selected photos in timeline order with %s",
    async (_name, extra, pickId, activeId) => {
      const { selection, actions, api } = setup(
        extra.map((e, i) => photo(i + 1, 1, e)),
      );
      selection.click(2);
      selection.click(0, { toggle: true });

      await actions.openCompare();

      expect(actions.compare).toEqual({ ids: [1, 3], pickId, activeId });
      expect(api.photoSeries).not.toHaveBeenCalled();
    },
  );

  it("compares the series when all of its photos are selected", async () => {
    const { list, selection, actions, api } = setup();
    list.runs = [{ group: { series_id: 1, count: 3 } as PhotoGroup, start: 0 }];
    selection.clickRange(0, 2);
    await actions.openCompare();
    expect(api.photoSeries).toHaveBeenCalledWith(1);

    selection.clickRange(0, 1);
    await actions.openCompare();
    expect(actions.compare?.ids).toEqual([1, 2]);
    expect(api.photoSeries).toHaveBeenCalledTimes(1);
  });

  it("explains that comparing needs a series", async () => {
    const { selection, actions } = setup([photo(1, null)]);
    selection.click(0);

    await actions.openCompare();

    expect(actions.compare).toBeNull();
    expect(actions.error).toMatch(/series/i);
  });

  it("selects the photo a comparison ended on", () => {
    const { selection, actions } = setup();
    actions.compare = { ids: [1, 3] };
    actions.closeCompare(3);
    expect(actions.compare).toBeNull();
    expect(selection.focus).toBe(2);
  });

  it("rejects the open suggested rejects of the series, with a note", async () => {
    const { selection, actions, rejecter } = setup();
    selection.click(0);

    await actions.acceptSuggestedRejects();

    expect(rejecter.flagPhotos).toHaveBeenCalledWith(
      [expect.objectContaining({ id: 2 })],
      "reject",
    );
    expect(actions.note).toMatch(/1/);
  });

  it("does nothing on a photo outside any series", async () => {
    const { selection, actions, api } = setup([photo(1, null)]);
    selection.click(0);

    await actions.acceptSuggestedRejects();
    await actions.chooseBest();

    expect(api.photoSeries).not.toHaveBeenCalled();
    expect(api.chooseBest).not.toHaveBeenCalled();
  });

  it.each([
    [false, true],
    [true, false],
  ])(
    "makes a photo the best (already best: %s) and refreshes",
    async (best, choose) => {
      const { selection, actions, api, list } = setup([
        photo(1, 1, { best_in_series: best }),
      ]);
      selection.click(0);

      await actions.chooseBest();

      expect(api.chooseBest).toHaveBeenCalledWith(1, choose);
      expect(list.refresh).toHaveBeenCalled();
    },
  );

  it("reports a failed action", async () => {
    const { selection, actions, api } = setup();
    api.chooseBest.mockRejectedValueOnce(new Error("busy"));
    selection.click(0);

    await actions.chooseBest();

    expect(actions.error).toBe("busy");
  });

  it.each<[SeriesEditView | null, SeriesEditView | null]>([
    [null, "split"],
    ["split", null],
  ])(
    "splits a pose (current edit %s → %s) and keeps the focus on the photo",
    async (current, sent) => {
      const posed = (id: number) => photo(id, 1, { pose: 1 });
      const { selection, actions, api, list } = setup([1, 2, 3].map(posed));
      api.photoSeries.mockResolvedValueOnce(
        series([1, 2, 3], { pose_edit: current }),
      );
      list.refresh.mockImplementationOnce(async () => {
        list.photos = [2, 3, 1].map(posed);
      });
      selection.click(0);

      await actions.correctPose("split");

      expect(api.editSeries).toHaveBeenCalledWith(1, sent, "pose");
      expect(selection.focus).toBe(2);
    },
  );

  it("records a correction for undo and redo", async () => {
    const { selection, actions, api, steps } = setup([
      photo(1, 1, { pose: 1 }),
    ]);
    selection.click(0);
    await actions.correctPose("join");

    expect(steps).toHaveLength(1);
    await steps[0]!.undo();
    expect(api.editSeries).toHaveBeenLastCalledWith(1, null, "pose");
    await steps[0]!.redo();
    expect(api.editSeries).toHaveBeenLastCalledWith(1, "join", "pose");
  });

  it("only splits poses of people and animals", async () => {
    const { selection, actions, api } = setup();
    selection.click(0);

    await actions.correctPose("split");

    expect(api.editSeries).not.toHaveBeenCalled();
    expect(actions.error).not.toBeNull();
  });

  it.each([
    ["a", false, "photoSeries"],
    ["B", false, "chooseBest"],
    ["s", true, "editSeries"],
    ["J", true, "editSeries"],
  ] as const)("runs the %s key", async (key, shift, call) => {
    const { selection, actions, api } = setup([photo(1, 1, { pose: 1 })]);
    selection.click(0);

    expect(actions.key(key, shift)).toBe(true);
    await vi.waitFor(() => expect(api[call]).toHaveBeenCalled());
  });

  it("leaves S and J without Shift to the series", () => {
    const { actions } = setup();
    expect(actions.key("s", false)).toBe(false);
    expect(actions.key("j", false)).toBe(false);
  });

  it("ignores other keys", () => {
    const { actions } = setup();
    expect(actions.key("q", false)).toBe(false);
  });
});
