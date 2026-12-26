import { describe, expect, it, vi } from "vitest";
import { FakeLibrary } from "./fake-library";
import { Filters } from "./filters.svelte";
import { photoById } from "./library-places";
import { LibrarySearch } from "./library-search.svelte";
import { LibraryTimeline } from "./library-timeline.svelte";
import { LibraryViews } from "./library-views.svelte";
import { Selection } from "./selection.svelte";
import { LibraryStore } from "./store.svelte";

/** Two series of three photos taken in turns, on two days. */
async function setup() {
  const library = new FakeLibrary([3, 3, 1], {
    days: ["2026-10-12", "2026-10-12", "2026-10-11"],
    taken: [1, 4, 2, 5, 3, 6, 7],
  });
  const store = new LibraryStore(library.api);
  store.onreorder = (before, after) =>
    selection.remap(before, after, store.total);
  const filters = new Filters(null);
  const views = new LibraryViews();
  const selection = new Selection();
  const search = new LibrarySearch(
    { searchPhotos: async () => [{ photo_id: 5 }, { photo_id: 1 }] },
    store,
    (text) => text,
  );
  const screen = { first: 0, shown: true, scrollTo: vi.fn() };
  const timeline = new LibraryTimeline({
    filters,
    views,
    store,
    selection,
    search,
    photoById: (id) => photoById(library.api, id),
    firstVisible: () => (screen.shown ? screen.first : 0),
    scrollTo: (index) => {
      if (screen.shown) screen.scrollTo(index);
      return screen.shown;
    },
  });
  /** What the effect of the library does after a change. */
  const follow = async () => {
    timeline.follow();
    await timeline.settled();
  };
  await follow();
  const ids = () => store.photos.map((p) => p.id);
  const focused = () => store.photos[selection.focus ?? -1]?.id;
  const chosen = () => [...selection.selected].map((i) => ids()[i]);
  return {
    library,
    store,
    filters,
    views,
    selection,
    timeline,
    screen,
    follow,
    ids,
    focused,
    chosen,
  };
}

describe("LibraryTimeline", () => {
  it("loads what the view asks for and says what that is", async () => {
    const { views, filters, timeline, follow, ids } = await setup();
    expect(ids()).toEqual([1, 4, 2, 5, 3, 6, 7]);
    expect(timeline.shown).toEqual({
      scope: "all",
      grouped: false,
      filtered: false,
    });
    views.openDay("2026-10-11");
    await follow();
    expect(ids()).toEqual([7]);
    expect(timeline.shown).toMatchObject({
      scope: "day 2026-10-11",
      grouped: true,
    });
    filters.flags = ["pick"];
    await follow();
    expect(ids()).toEqual([]);
    expect(timeline.shown?.filtered).toBe(true);
  });

  it("does nothing when nothing changed", async () => {
    const { store, follow, selection } = await setup();
    selection.click(2);
    const { photos } = store;
    await follow();
    expect(store.photos).toBe(photos);
    expect(selection.focus).toBe(2);
  });

  it("keeps the current and the selected photos in another view", async () => {
    const { views, selection, follow, ids, focused, chosen } = await setup();
    selection.set([1, 2]);
    selection.focus = 2;
    views.show("series");
    await follow();
    expect(ids()).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(focused()).toBe(2);
    expect(chosen()).toEqual([2, 4]);
  });

  it("starts anew for other photos and other orders", async () => {
    const { views, filters, selection, screen, follow } = await setup();
    screen.first = 3;
    selection.click(3);
    filters.sort = "captured_asc";
    await follow();
    expect(selection.focus).toBeNull();
    selection.click(3);
    views.openDay("2026-10-12");
    await follow();
    expect(selection.focus).toBeNull();
    views.back();
    await follow();
    expect(selection.focus).toBeNull();
    expect(screen.scrollTo).not.toHaveBeenCalled();
  });

  it("scrolls to what was on screen when no photo is the current one", async () => {
    const { views, selection, screen, follow } = await setup();
    screen.first = 2;
    views.show("series");
    await follow();
    // Photo 2, which is second there.
    expect(screen.scrollTo).toHaveBeenCalledExactlyOnceWith(1);
    expect(selection.size).toBe(0);
  });

  it("comes back to that from the calendar, where there is no timeline", async () => {
    const { views, screen, timeline } = await setup();
    screen.first = 2;
    views.show("calendar");
    // It leaves the screen right after.
    timeline.follow();
    screen.shown = false;
    await timeline.settled();
    expect(screen.scrollTo).not.toHaveBeenCalled();
    views.show("photos");
    timeline.follow();
    screen.shown = true;
    await timeline.settled();
    expect(screen.scrollTo).toHaveBeenCalledExactlyOnceWith(2);
  });

  it("lets a click while loading win", async () => {
    const { views, selection, timeline, focused } = await setup();
    selection.click(2);
    views.show("series");
    timeline.follow();
    selection.click(5);
    await timeline.settled();
    expect(selection.focus).toBe(5);
    expect(focused()).toBe(6);
  });

  it("keeps the photo also when it changes its mind at once", async () => {
    const { views, selection, timeline, ids, focused } = await setup();
    selection.click(2);
    views.show("series");
    timeline.follow();
    views.show("photos");
    timeline.follow();
    await timeline.settled();
    expect(ids()).toEqual([1, 4, 2, 5, 3, 6, 7]);
    expect(focused()).toBe(2);
  });

  it("keeps the place when one series is expanded", async () => {
    const { filters, selection, follow, ids, focused } = await setup();
    filters.stacked = true;
    await follow();
    expect(ids()).toEqual([3, 6, 7]);
    selection.click(1);
    filters.toggleExpanded(1);
    await follow();
    expect(ids()).toEqual([1, 2, 3, 6, 7]);
    expect(focused()).toBe(6);
  });
});
