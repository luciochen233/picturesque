import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeLibrary } from "./fake-library";
import { Selection } from "./selection.svelte";
import { LibraryStore } from "./store.svelte";
import Timeline from "./Timeline.svelte";

const SCREEN = 800;

// jsdom lays nothing out: the timeline is one column, 800 px high.
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(
    SCREEN,
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly report: (entries: unknown[]) => void) {}
      observe() {
        this.report([{ contentRect: { width: 220, height: SCREEN } }]);
      }
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function show(sizes: number[], props = {}) {
  const library = new FakeLibrary(sizes);
  const store = new LibraryStore(library.api);
  const selection = new Selection();
  await store.setFilter({});
  render(Timeline, { store, selection, ...props });
  await tick();
  const viewport = screen.getByTestId("timeline");
  const scrollTo = async (top: number) => {
    viewport.scrollTop = top;
    await fireEvent.scroll(viewport);
    await new Promise(requestAnimationFrame);
    await tick();
  };
  return { library, store, selection, viewport, scrollTo };
}

describe("Timeline", () => {
  it("draws only what is on screen, but whole cards", async () => {
    const { scrollTo } = await show([60, 60]);
    const drawn = document.querySelectorAll("button.tile").length;
    expect(drawn).toBeGreaterThan(0);
    expect(drawn).toBeLessThan(20);
    // Scrolled past the header, the card still reaches above the screen.
    await scrollTo(3000);
    expect(screen.queryByTestId("group-header")).toBeNull();
    const card = screen.getByTestId("series-card");
    expect(parseFloat(card.style.top)).toBeLessThan(200);
    expect(parseFloat(card.style.height)).toBeGreaterThan(8000);
  });

  it("falls back to frames when the series cannot be loaded", async () => {
    const library = new FakeLibrary([3, 1]);
    library.api.photoGroups = () => Promise.reject(new Error("busy"));
    const store = new LibraryStore(library.api);
    await store.setFilter({});
    render(Timeline, { store, selection: new Selection() });
    await tick();
    expect(document.querySelectorAll("button.tile")).toHaveLength(4);
    expect(screen.queryByTestId("series-card")).toBeNull();
    expect(screen.getAllByTestId("series-frame").length).toBeGreaterThan(0);
  });

  it("keeps the focused photo in view, but not after scrolling away", async () => {
    const { store, selection, viewport, scrollTo } = await show([1, 60]);
    selection.click(30);
    await tick();
    expect(viewport.scrollTop).toBeGreaterThan(SCREEN);

    // A refresh leaves the place alone once the user has scrolled on.
    await scrollTo(0);
    await store.refresh();
    await tick();
    expect(viewport.scrollTop).toBe(0);

    selection.click(31);
    await tick();
    expect(viewport.scrollTop).toBeGreaterThan(SCREEN);
  });

  it("reports the photos on screen and the first of them", async () => {
    const onvisible = vi.fn<(ids: number[], first: number) => void>();
    const { scrollTo } = await show([1, 60], { onvisible });
    expect(onvisible.mock.lastCall![1]).toBe(0);
    await scrollTo(3000);
    const [ids, first] = onvisible.mock.lastCall!;
    expect(first).toBeGreaterThan(5);
    expect(ids[0]).toBe(first + 1);
  });

  it("opens the menu of the tile or series under the pointer only", async () => {
    const onmenu = vi.fn();
    await show([2, 3], { onmenu });
    const at = { clientX: 5, clientY: 6 };
    await fireEvent.contextMenu(
      document.querySelector('[data-photo-id="2"] img')!,
      at,
    );
    expect(onmenu).toHaveBeenLastCalledWith(
      { index: 1, header: false },
      { x: 5, y: 6 },
    );
    await fireEvent.contextMenu(screen.getAllByTestId("group-title")[1]!, at);
    expect(onmenu).toHaveBeenLastCalledWith(
      { index: 2, header: true },
      { x: 5, y: 6 },
    );
    onmenu.mockClear();
    // The web view's own menu shows nowhere in the timeline.
    expect(
      await fireEvent.contextMenu(screen.getByTestId("day-header"), at),
    ).toBe(false);
    expect(onmenu).not.toHaveBeenCalled();
  });
});
