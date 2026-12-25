import { describe, expect, it, vi } from "vitest";
import type { PhotoSummary, SeriesView } from "../api";
import { ComparePhotos, type CompareApi } from "./compare-photos.svelte";

function photo(id: number, over: Partial<PhotoSummary> = {}): PhotoSummary {
  return {
    id,
    flag: "unflagged",
    rating: 0,
    width: null,
    height: null,
    series_id: 1,
    best_in_series: false,
    ...over,
  } as PhotoSummary;
}

function setup(list: PhotoSummary[]) {
  const ids = list.map((p) => p.id);
  const api = {
    queryPhotos: vi.fn<CompareApi["queryPhotos"]>(async () => ({
      total: list.length,
      next_cursor: null,
      photos: list,
    })),
    chooseBest: vi.fn<CompareApi["chooseBest"]>(
      async (id, best) =>
        ({
          leaf_photo_ids: ids,
          best_photo_id: best ? id : ids[0],
        }) as SeriesView,
    ),
  };
  return { api, photos: new ComparePhotos(ids, api) };
}

const best = (photos: ComparePhotos) =>
  Object.values(photos.byId)
    .filter((p) => p.best_in_series)
    .map((p) => p.id);

describe("ComparePhotos", () => {
  it("loads the photos and follows decisions", async () => {
    const { api, photos } = setup([photo(1), photo(2)]);
    expect(photos.loaded).toBe(false);
    await photos.load();
    expect(api.queryPhotos).toHaveBeenCalledWith({
      photo_ids: [1, 2],
      limit: 2,
    });
    expect(photos.loaded).toBe(true);
    expect(photos.oneSeries).toBe(true);
    photos.apply([
      { photo_id: 2, flag: "reject", rating: 3 },
      { photo_id: 9, flag: "pick", rating: 1 },
    ]);
    expect(photos.byId[2]).toMatchObject({ flag: "reject", rating: 3 });
    expect(photos.byId[9]).toBeUndefined();
  });

  it("asks for long lists in pieces", async () => {
    const { api, photos } = setup(
      Array.from({ length: 1200 }, (_, k) => photo(k + 1)),
    );
    await photos.load();
    expect(
      api.queryPhotos.mock.calls.map(([q]) => q.photo_ids?.length),
    ).toEqual([1000, 200]);
  });

  it("moves the star to the new pick within one series", async () => {
    const { api, photos } = setup([
      photo(1, { best_in_series: true }),
      photo(2),
      photo(3, { series_id: 7 }),
      photo(4, { series_id: null }),
      photo(5, { series_id: null }),
    ]);
    // Asked before the photos are there: it waits for them.
    void photos.load();
    await photos.promoted(2, 1);
    expect(api.chooseBest.mock.calls).toEqual([[2, true]]);
    expect(best(photos)).toEqual([2]);
    await photos.promoted(3, 2);
    await photos.promoted(4, 5);
    expect(api.chooseBest).toHaveBeenCalledTimes(1);
    expect(photos.oneSeries).toBe(false);
  });

  it("chooses the best photo and withdraws the choice", async () => {
    const { api, photos } = setup([photo(1), photo(2)]);
    await photos.load();
    await photos.toggleBest(2);
    expect(best(photos)).toEqual([2]);
    await photos.toggleBest(2);
    expect(api.chooseBest).toHaveBeenLastCalledWith(2, false);
    expect(best(photos)).toEqual([1]);
  });

  it("says what went wrong, and recovers", async () => {
    const { api, photos } = setup([photo(1), photo(2)]);
    api.queryPhotos.mockRejectedValueOnce(new Error("offline"));
    await photos.load();
    expect(photos.error).toContain("offline");
    expect(photos.loaded).toBe(true);
    await photos.load();
    expect(photos.error).toBeNull();
    api.chooseBest.mockRejectedValueOnce(new Error("busy"));
    await photos.promoted(2, 1);
    expect(photos.error).toContain("busy");
    expect(best(photos)).toEqual([]);
  });

  it("knows sizes from the catalog, else from the images", async () => {
    const { photos } = setup([
      photo(1, { width: 8000, height: 5000 }),
      photo(2),
    ]);
    await photos.load();
    expect(photos.sizeOf(1)).toEqual({ width: 8000, height: 5000 });
    photos.measure(1, { width: 2048, height: 1280 }, false);
    expect(photos.sizeOf(1)?.width).toBe(8000);
    expect(photos.sizeOf(2)).toBeNull();
    photos.measure(2, { width: 2048, height: 1280 }, false);
    expect(photos.sizeOf(2)?.width).toBe(2048);
    photos.measure(2, { width: 6000, height: 3750 }, true);
    expect(photos.sizeOf(2)?.width).toBe(6000);
    photos.measure(2, { width: 0, height: 0 }, true);
    expect(photos.sizeOf(2)?.width).toBe(6000);
  });
});
