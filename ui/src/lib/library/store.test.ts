import { describe, expect, it, vi } from "vitest";
import type { PhotoFacets, PhotoGroup, PhotoPage, PhotoSummary } from "../api";
import { LibraryStore, type LibraryApi } from "./store.svelte";

function photo(id: number, city: string | null = null): PhotoSummary {
  return {
    id,
    captured_at: null,
    day: null,
    camera: null,
    lens: null,
    city,
    country: null,
    flag: "unflagged",
    rating: 0,
    width: null,
    height: null,
    has_raw: false,
    has_image: true,
    file_name: `${id}.jpg`,
    series_id: null,
    best_in_series: false,
    series_size: 0,
    leaf_id: null,
    leaf_size: 0,
    stack_size: 0,
    subject: null,
    pose: null,
    view: null,
    settings_tag: null,
    quality: null,
    aesthetic: null,
    eyes_closed: null,
    faces: 0,
    keeper: false,
    suggested_reject: null,
  };
}

function facets(total: number): PhotoFacets {
  return {
    total,
    first_day: null,
    last_day: null,
    days: [{ value: "2026-10-12", count: total }],
    cameras: [],
    lenses: [],
    places: [],
    flags: [],
    auto_picked: 0,
    suggested_rejects: [],
    ratings: [0, 0, 0, 0, 0, 0],
    series: 0,
    series_undecided: 0,
  };
}

/** A run of `count` photos of series `id` on the facets' only day. */
function group(id: number | null, count: number): PhotoGroup {
  return {
    series_id: id,
    day: "2026-10-12",
    count,
    size: count,
    likeliness: 0.9,
    edited: false,
    start: null,
  };
}

/** A backend with `total` photos served in pages. */
function backend(
  total: number,
  cityOf = (_: number): string | null => null,
): LibraryApi {
  return {
    photoFacets: vi.fn().mockResolvedValue(facets(total)),
    photoGroups: vi.fn().mockResolvedValue([group(1, total)]),
    queryPhotos: vi.fn(async (q): Promise<PhotoPage> => {
      const start = q.cursor ? Number(q.cursor) : 0;
      const end = Math.min(total, start + (q.limit ?? 200));
      const photos = Array.from({ length: end - start }, (_, i) =>
        photo(start + i + 1, cityOf(start + i)),
      );
      return { photos, next_cursor: end < total ? String(end) : null, total };
    }),
  };
}

describe("LibraryStore", () => {
  it("loads facets and the first page", async () => {
    const store = new LibraryStore(backend(1000));

    await store.load();

    expect(store.total).toBe(1000);
    expect(store.photos).toHaveLength(300);
    expect(store.sections).toEqual([
      { day: "2026-10-12", start: 0, count: 1000 },
    ]);
  });

  it("asks for no series where photos are at their own time", async () => {
    const api = backend(10);
    const store = new LibraryStore(api);
    await store.setFilter({ flat: true });
    await store.refresh();
    await store.refreshFacets();
    expect(api.photoGroups).not.toHaveBeenCalled();
    expect(store.runs).toBeNull();
    expect(store.sections[0]!.day).toBe("2026-10-12");

    await store.setFilter({});
    expect(api.photoGroups).toHaveBeenCalledOnce();
    expect(store.runs).not.toBeNull();
  });

  it("tells the order in time, when it has one", async () => {
    const store = new LibraryStore(backend(10));
    await store.setFilter({ flat: true });
    expect(store.timeOrder).toBe("descending");
    await store.setFilter({ sort: "captured_asc" });
    expect(store.timeOrder).toBe("ascending");
    await store.setFilter({ sort: "quality_desc" });
    expect(store.timeOrder).toBeNull();
    await store.setFilter({}, { ids: [2, 5], label: "Matching" });
    expect(store.timeOrder).toBeNull();
  });

  it("loads further pages only as needed", async () => {
    const api = backend(1000);
    const store = new LibraryStore(api);
    await store.load();

    await store.ensureLoaded(650);
    expect(store.photos).toHaveLength(900);
    await store.ensureLoaded(100);
    expect(api.queryPhotos).toHaveBeenCalledTimes(3);
    await store.ensureLoaded(5000);
    expect(store.photos).toHaveLength(1000);
  });

  it("serializes overlapping requests", async () => {
    const api = backend(1000);
    const store = new LibraryStore(api);
    await store.load();

    await Promise.all([
      store.ensureLoaded(400),
      store.ensureLoaded(500),
      store.ensureLoaded(320),
    ]);

    expect(store.photos).toHaveLength(600);
    expect(new Set(store.photos.map((p) => p.id)).size).toBe(600);
  });

  it("refreshes the loaded photos in place", async () => {
    const api = backend(1000);
    const store = new LibraryStore(api);
    await store.load();
    await store.ensureLoaded(400);

    vi.mocked(api.photoFacets).mockResolvedValue(facets(999));
    await store.refresh();

    expect(store.total).toBe(999);
    expect(store.photos).toHaveLength(600);
    await store.ensureLoaded(700);
    expect(store.photos.map((p) => p.id).slice(598, 602)).toEqual([
      599, 600, 601, 602,
    ]);
  });

  it("shows ranked photos in ranking order under one heading", async () => {
    const api = backend(10);
    vi.mocked(api.queryPhotos).mockImplementation(async (q) => ({
      // The backend returns matches in its own order.
      photos: (q.photo_ids ?? [])
        .filter((id) => id !== 7)
        .sort()
        .map((id) => photo(id)),
      next_cursor: null,
      total: 3,
    }));
    vi.mocked(api.photoFacets).mockResolvedValue(facets(3));
    const store = new LibraryStore(api);

    await store.setFilter(
      { min_rating: 2 },
      { ids: [9, 7, 2, 5], label: "Matching “dog”" },
    );

    expect(api.queryPhotos).toHaveBeenCalledWith({
      min_rating: 2,
      photo_ids: [9, 7, 2, 5],
      limit: 1000,
    });
    expect(store.photos.map((p) => p.id)).toEqual([9, 2, 5]);
    expect(store.sections).toEqual([
      { day: null, label: "Matching “dog”", start: 0, count: 3 },
    ]);
    await store.refresh();
    expect(store.photos.map((p) => p.id)).toEqual([9, 2, 5]);

    // Without a ranking, the timeline is back.
    vi.mocked(api.photoFacets).mockResolvedValue(facets(10));
    await store.setFilter({});
    expect(store.sections[0]!.day).toBe("2026-10-12");
  });

  it("drops the search heading when a refresh overtakes clearing the search", async () => {
    const api = backend(10);
    const store = new LibraryStore(api);
    await store.setFilter({}, { ids: [2, 5], label: "Matching “red”" });

    // Clearing the search reloads; a refresh (series changed) starts
    // meanwhile and wins.
    const cleared = store.setFilter({});
    const refreshed = store.refresh();
    await Promise.all([cleared, refreshed]);

    // The timeline's day sections, not the search heading.
    expect(store.sections[0]!.day).toBe("2026-10-12");
  });

  it("refreshes only the counts", async () => {
    const api = backend(1000);
    const store = new LibraryStore(api);
    await store.load();
    vi.mocked(api.photoFacets).mockResolvedValue(facets(999));
    await store.refreshFacets();
    expect(store.total).toBe(999);
    expect(store.photos).toHaveLength(300);
  });

  it("lists the cities of a section's loaded photos", async () => {
    const store = new LibraryStore(
      backend(5, (i) => (i < 3 ? "Lisbon" : "Porto")),
    );
    await store.load();

    expect(store.places({ day: "2026-10-12", start: 0, count: 5 })).toEqual([
      "Lisbon",
      "Porto",
    ]);
  });

  it("reports errors", async () => {
    const store = new LibraryStore({
      photoFacets: vi.fn().mockRejectedValue(new Error("catalog unavailable")),
      photoGroups: vi.fn().mockRejectedValue(new Error("catalog unavailable")),
      queryPhotos: vi.fn(),
    });

    await store.load();

    expect(store.error).toBe("catalog unavailable");
  });
});

describe("LibraryStore filters", () => {
  it("sends the filter with facets and every page", async () => {
    const api = backend(700);
    const store = new LibraryStore(api);

    await store.setFilter({ flags: ["pick"] });
    await store.ensureLoaded(400);

    expect(api.photoFacets).toHaveBeenCalledWith({ flags: ["pick"] });
    for (const [q] of (api.queryPhotos as ReturnType<typeof vi.fn>).mock
      .calls) {
      expect(q.flags).toEqual(["pick"]);
    }
  });
});

describe("LibraryStore series", () => {
  const starts = (store: LibraryStore) =>
    store.runs?.map((r) => [r.group.series_id, r.start]) ?? null;

  it("loads the series with the same filter as the photos", async () => {
    const api = backend(5);
    vi.mocked(api.photoGroups).mockResolvedValue([group(1, 3), group(4, 2)]);
    const store = new LibraryStore(api);

    await store.setFilter({ flags: ["pick"], sort: "captured_asc" });

    expect(api.photoGroups).toHaveBeenCalledWith({
      flags: ["pick"],
      sort: "captured_asc",
    });
    expect(starts(store)).toEqual([
      [1, 0],
      [4, 3],
    ]);
  });

  it.each(["imported_desc", "quality_desc"] as const)(
    "has none when sorted by %s",
    async (sort) => {
      const api = backend(5);
      const store = new LibraryStore(api);
      await store.setFilter({ sort });
      await store.refresh();
      await store.refreshFacets();
      expect(api.photoGroups).not.toHaveBeenCalled();
      expect(store.runs).toBeNull();
    },
  );

  it("has none for search results", async () => {
    const api = backend(5);
    const store = new LibraryStore(api);
    await store.load();
    await store.setFilter({}, { ids: [2, 5], label: "Matching" });
    await store.refreshFacets();
    expect(api.photoGroups).toHaveBeenCalledTimes(1);
    expect(store.runs).toBeNull();
  });

  it("shows the photos without series when they cannot be loaded", async () => {
    const api = backend(5);
    vi.mocked(api.photoGroups).mockRejectedValue(new Error("busy"));
    const store = new LibraryStore(api);

    await store.load();

    expect(store.error).toBeNull();
    expect(store.photos).toHaveLength(5);
    expect(store.runs).toBeNull();
  });

  it("waits for counts that agree before it uses the series", async () => {
    const api = backend(5);
    vi.mocked(api.photoGroups).mockResolvedValue([group(1, 4)]);
    const store = new LibraryStore(api);
    await store.load();
    expect(store.runs).toBeNull();

    vi.mocked(api.photoGroups).mockResolvedValue([group(1, 4), group(null, 1)]);
    await store.refresh();
    expect(store.runs).toHaveLength(2);
  });

  it("follows the counts after decisions, keeping the series on failure", async () => {
    const api = backend(5);
    const store = new LibraryStore(api);
    await store.load();

    vi.mocked(api.photoGroups).mockResolvedValue([group(1, 2), group(3, 3)]);
    await store.refreshFacets();
    expect(store.runs).toHaveLength(2);

    vi.mocked(api.photoGroups).mockRejectedValue(new Error("busy"));
    await store.refreshFacets();
    expect(store.runs).toHaveLength(2);
  });
});

describe("LibraryStore stacking", () => {
  it("expands a series in place, telling where photos went", async () => {
    const api = backend(400);
    const store = new LibraryStore(api);
    await store.setFilter({ collapse_series: true });
    await store.ensureLoaded(399);
    const moved = vi.fn();
    store.onreorder = moved;
    await store.updateFilter({ collapse_series: true, expanded_series: [3] });
    expect(moved).toHaveBeenCalledTimes(1);
    expect(store.photos).toHaveLength(400);
    expect(api.photoGroups).toHaveBeenLastCalledWith({
      collapse_series: true,
      expanded_series: [3],
    });
  });

  it("knows which photos only stacking hides", async () => {
    const api = backend(3);
    const store = new LibraryStore(api);
    await store.setFilter({
      flags: ["pick"],
      collapse_series: true,
      expanded_series: [3],
    });
    vi.mocked(api.queryPhotos).mockResolvedValueOnce({
      photos: [photo(2)],
    } as PhotoPage);
    expect(await store.matching([1, 2])).toEqual(new Set([2]));
    expect(api.queryPhotos).toHaveBeenLastCalledWith({
      flags: ["pick"],
      photo_ids: [1, 2],
      limit: 2,
    });
  });

  it("asks only for photos a search found", async () => {
    const api = backend(3);
    const store = new LibraryStore(api);
    await store.setFilter({}, { ids: [2, 3], label: "x" });
    await store.matching([1, 2]);
    expect(api.queryPhotos).toHaveBeenLastCalledWith(
      expect.objectContaining({ photo_ids: [2] }),
    );
    expect(await store.matching([1])).toEqual(new Set());
  });
});

describe("LibraryStore loading and reloading at once", () => {
  it("loads the rest in large pages", async () => {
    const api = backend(5000);
    const store = new LibraryStore(api);
    await store.load();
    await store.ensureLoaded(4999);

    expect(store.photos).toHaveLength(5000);
    expect(vi.mocked(api.queryPhotos).mock.calls.length).toBeLessThan(10);
  });

  it("keeps loading when the list is reloaded meanwhile", async () => {
    const api = backend(1000);
    const store = new LibraryStore(api);
    await store.load();

    const loaded = store.ensureLoaded(999);
    const refreshed = store.refresh();
    await Promise.all([loaded, refreshed]);

    // Every photo once, in order: no page of the old list in the new one.
    expect(store.photos.map((p) => p.id)).toEqual(
      Array.from({ length: 1000 }, (_, i) => i + 1),
    );
  });

  it("finishes a refresh only when a newer one is done", async () => {
    const api = backend(3);
    const store = new LibraryStore(api);
    await store.load();

    const first = store.refresh();
    vi.mocked(api.photoFacets).mockResolvedValue(facets(7));
    void store.refresh();
    await first;

    expect(store.total).toBe(7);
  });
});
