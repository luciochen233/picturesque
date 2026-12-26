import { describe, expect, it, vi } from "vitest";
import { Culling } from "./culling.svelte";
import { FakeLibrary } from "./fake-library";
import { Filters } from "./filters.svelte";
import { LibraryCursor } from "./library-cursor.svelte";
import { LibraryPlaces, photoById } from "./library-places";
import { Selection } from "./selection.svelte";
import type { SeriesActions } from "./series-actions.svelte";
import { Stacks } from "./stack";
import { LibraryStore } from "./store.svelte";

/** Stacked series 1 (photos 1–3, 3 on top) and 4 (4, 5), and photo 6. */
async function setup() {
  const library = new FakeLibrary([3, 2, 1]);
  const store = new LibraryStore(library.api);
  const filters = new Filters(null);
  filters.stacked = true;
  await store.setFilter(filters.toQuery());
  const selection = new Selection();
  const cursor = new LibraryCursor(store, selection, { photoSeries: vi.fn() });
  const byId = vi.fn((id: number) => photoById(library.api, id));
  const series = { switchCompare: vi.fn(), leaveForLoupe: vi.fn() };
  const culling = new Culling(library.api, store);
  const places = new LibraryPlaces(
    store,
    new Stacks(filters, store, async () => {
      await store.updateFilter(filters.toQuery());
    }),
    selection,
    cursor,
    series as unknown as SeriesActions,
    culling,
    byId,
  );
  return { store, selection, cursor, byId, series, culling, places };
}

describe("LibraryPlaces", () => {
  it("goes to the stack a photo is in", async () => {
    const { selection, places } = await setup();
    await places.goTo(4);
    expect(selection.focus).toBe(1);
    await places.goTo(6);
    expect(selection.focus).toBe(2);
  });

  it("keeps a selection around the current photo", async () => {
    const { selection, places } = await setup();
    selection.clickRange(0, 2);
    await places.goTo(3);
    expect(selection.size).toBe(3);
  });

  it("shows the photo itself when the loupe is open", async () => {
    const { cursor, places } = await setup();
    cursor.open(0);
    await places.goTo(4);
    expect(cursor.loupe).toBe(1);
    expect(cursor.inside?.id).toBe(4);
  });

  it("does not take the user back who moved on, or to a photo that is gone", async () => {
    const { selection, byId, places } = await setup();
    byId.mockImplementationOnce(async () => {
      selection.click(2);
      return null;
    });
    await places.goTo(1);
    expect(selection.focus).toBe(2);
    byId.mockRejectedValueOnce(new Error("busy"));
    await places.goTo(1);
    expect(selection.focus).toBe(2);
  });

  it("says when a compared photo is hidden by the filters", async () => {
    const { series, culling, places } = await setup();
    await places.show("preview", 6, undefined);
    expect(series.leaveForLoupe).toHaveBeenCalledWith(2, undefined, undefined);
    await places.show("preview", 99, undefined);
    expect(culling.error).toMatch(/\w/);
    await places.show("classic", 6, 4);
    expect(series.switchCompare).toHaveBeenCalledWith("classic", 6, 4);
  });
});
