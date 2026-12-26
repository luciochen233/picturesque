import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEvent } from "../api";
import { FakeLibrary } from "./fake-library";
import LibraryView from "./LibraryView.svelte";

let library: FakeLibrary;
const setDecisions = vi.fn();
/** Sends the library an event of the backend. */
let emit: (event: AppEvent) => void = () => {};
vi.mock("../api", async (original) => {
  const never = () => new Promise(() => {});
  const call =
    (name: keyof FakeLibrary["api"]) =>
    (...args: unknown[]) =>
      (library.api[name] as (...args: unknown[]) => unknown)(...args);
  return {
    ...(await original<typeof import("../api")>()),
    queryPhotos: call("queryPhotos"),
    photoFacets: call("photoFacets"),
    photoGroups: call("photoGroups"),
    photoSeries: call("photoSeries"),
    chooseBest: call("chooseBest"),
    mergeSeries: call("mergeSeries"),
    splitSeries: call("splitSeries"),
    resetSeries: call("resetSeries"),
    assignSeries: call("assignSeries"),
    setDecisions: (changes: never[]) => {
      setDecisions(changes);
      return library.api.setDecisions(changes);
    },
    onAppEvent: (handler: typeof emit) => {
      emit = handler;
      return () => {};
    },
    analysisStatus: never,
    sidecarStatus: never,
    getPhoto: never,
    criticStatus: never,
  };
});

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  setDecisions.mockClear();
  // jsdom lays nothing out: the library counts as shown.
  vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockReturnValue(
    document.body,
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Shows a library whose series have these sizes. */
async function show(...sizes: number[]) {
  library = new FakeLibrary(sizes);
  render(LibraryView);
  await waitFor(() => expect(tiles().length).toBeGreaterThan(0));
}

const tiles = () => [...document.querySelectorAll<HTMLElement>("button.tile")];
const tile = (id: number) =>
  document.querySelector<HTMLElement>(`button.tile[data-photo-id="${id}"]`)!;
const ids = (list = tiles()) => list.map((e) => Number(e.dataset.photoId));
const selected = () =>
  ids(tiles().filter((e) => e.getAttribute("aria-pressed") === "true"));
const titles = () =>
  screen.queryAllByTestId("group-title").map((e) => e.textContent?.trim());
/** Presses a key where the focus is; returns whether it was used. */
const press = async (key: string, keys = {}, at: Element = document.body) =>
  !(await fireEvent.keyDown(at, { key, ...keys }));
const cmd = { metaKey: true };
/** The file shown in the loupe. */
const loupeShows = () =>
  screen.queryByTestId("loupe-image")?.getAttribute("alt");
/** The candidate in the compare view. */
const candidate = () =>
  Number(
    document.querySelector<HTMLElement>(
      '[data-testid="compare-pane"][data-role="candidate"]',
    )?.dataset.photoId,
  );

describe("series in the library", () => {
  it("gives every series a card and header; single photos share rows", async () => {
    await show(3, 1, 1, 2);
    expect(titles()).toEqual(["Series · 3 photos", "Series · 2 photos"]);
    expect(screen.getAllByTestId("series-card")).toHaveLength(2);
    expect(screen.queryByTestId("series-frame")).toBeNull();
    expect(ids()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("selects a series with a click on its header, and adds others", async () => {
    await show(3, 1, 2);
    const [first, second] = screen.getAllByTestId("group-title");
    await fireEvent.click(first!);
    expect(selected()).toEqual([1, 2, 3]);
    expect(first).toHaveAttribute("aria-pressed", "true");
    await fireEvent.click(second!, cmd);
    expect(selected()).toEqual([1, 2, 3, 5, 6]);
    await fireEvent.click(first!, cmd);
    expect(selected()).toEqual([5, 6]);
    await fireEvent.click(first!);
    await fireEvent.click(second!, { shiftKey: true });
    expect(selected()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("merges the selection with M and says so", async () => {
    await show(3, 1, 2);
    expect(screen.queryByTestId("merge-series")).toBeNull();
    await fireEvent.click(tile(1));
    await fireEvent.click(tile(4), cmd);
    expect(screen.getByTestId("merge-series")).toHaveTextContent(
      "Merge into one series",
    );
    expect(await press("m")).toBe(true);
    await waitFor(() =>
      expect(screen.getByTestId("regroup-notice")).toHaveTextContent("4.jpg"),
    );
    expect(titles()).toEqual(["Series · 4 photos", "Series · 2 photos"]);
    expect(selected()).toEqual([1, 2, 3, 4]);
  });

  it("splits a series in two and undoes it from the notice", async () => {
    await show(5);
    await fireEvent.click(screen.getByTestId("group-split"));
    // Each half's best photo is named, and the first half is selected.
    const notice = await screen.findByTestId("regroup-notice");
    expect(notice).toHaveTextContent(/3\.jpg.*5\.jpg/);
    expect(titles()).toEqual(["Series · 3 photos", "Series · 2 photos"]);
    expect(selected()).toEqual([1, 2, 3]);
    expect(screen.getAllByTestId("group-edited")).toHaveLength(2);

    await fireEvent.click(screen.getByTestId("regroup-undo"));
    await waitFor(() => expect(titles()).toEqual(["Series · 5 photos"]));
    expect(screen.queryByTestId("regroup-notice")).toBeNull();
    expect(screen.queryByTestId("group-edited")).toBeNull();
  });

  it("undoes merges and flags in order with Cmd+Z", async () => {
    await show(2, 2);
    await fireEvent.click(tile(1));
    await press("p");
    await waitFor(() => expect(library.photo(1).flag).toBe("pick"));
    await press("a", cmd);
    await press("m");
    await waitFor(() => expect(titles()).toEqual(["Series · 4 photos"]));

    // Pressed while the merge is still being shown, it undoes the merge.
    await press("z", cmd);
    await waitFor(() => expect(library.series).toHaveLength(2));
    expect(library.photo(1).flag).toBe("pick");
    await press("z", cmd);
    await waitFor(() => expect(library.photo(1).flag).toBe("unflagged"));
    await press("z", { ...cmd, shiftKey: true });
    await press("z", { ...cmd, shiftKey: true });
    await waitFor(() => expect(library.series).toHaveLength(1));
    expect(library.photo(1).flag).toBe("pick");
  });

  it("compares the whole series from its header", async () => {
    await show(4, 1);
    await fireEvent.click(screen.getByTestId("group-compare"));
    const compare = await screen.findByRole("dialog", { name: /compare/i });
    // The best photo (4) stays, next to the first of the three others.
    expect(within(compare).getByRole("heading")).toHaveTextContent("4 photos");
    expect(screen.getByTestId("compare-position")).toHaveTextContent("1 / 3");
    await waitFor(() => {
      expect(compare).toHaveTextContent("4.jpg");
      expect(compare).toHaveTextContent("1.jpg");
    });
  });
});

describe("the context menu", () => {
  const entries = () =>
    screen.getAllByRole("menuitem").map((e) => e.dataset.testid);

  it("opens for a photo in place of the web view's own", async () => {
    await show(3, 2);
    // `fireEvent` returns false when the default was prevented.
    expect(await fireEvent.contextMenu(tile(2), { clientX: 9 })).toBe(false);
    expect(selected()).toEqual([2]);
    expect(entries()).toEqual([
      "menu-compare",
      "menu-preview",
      "menu-best",
      "menu-split",
      "menu-split-before",
      "menu-merge-next",
    ]);

    await fireEvent.click(screen.getByTestId("menu-split-before"));
    await waitFor(() => expect(library.series).toEqual([[1], [2, 3], [4, 5]]));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("returns a photo left alone by a split to the automatic grouping", async () => {
    await show(2, 1);
    await fireEvent.click(screen.getByTestId("group-split"));
    await waitFor(() => expect(library.series).toHaveLength(3));
    await screen.findByTestId("regroup-notice");
    await fireEvent.contextMenu(tile(1));
    await fireEvent.click(await screen.findByTestId("menu-reset"));
    await screen.findByText("Back to automatic grouping.");
    // A photo that was always alone has nothing to go back to.
    await fireEvent.contextMenu(tile(3));
    expect(entries()).not.toContain("menu-reset");
  });

  it("offers merging first inside a selection of several series", async () => {
    await show(2, 2);
    await fireEvent.click(tile(1));
    await fireEvent.click(tile(3), cmd);
    await fireEvent.contextMenu(tile(3));
    expect(selected()).toEqual([1, 3]);
    expect(entries()[0]).toBe("menu-merge-selected");
  });

  it("keeps its keys from the library", async () => {
    await show(2, 2);
    await fireEvent.contextMenu(screen.getAllByTestId("group-title")[0]!);
    expect(selected()).toEqual([1, 2]);
    await press("Escape");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(selected()).toEqual([1, 2]);
  });
});

describe("the library's keys", () => {
  it("opens the first photo on screen with Space, and closes it again", async () => {
    await show(2, 1);
    expect(await press(" ")).toBe(true);
    await screen.findByTestId("loupe");
    expect(await press(" ")).toBe(true);
    await waitFor(() => expect(screen.queryByTestId("loupe")).toBeNull());
    expect(selected()).toEqual([1]);
  });

  it("opens the focused photo, not the focused button", async () => {
    await show(1, 1, 1);
    await fireEvent.click(tile(2));
    const filters = screen.getByTestId("toggle-filters");
    expect(await press(" ", {}, filters)).toBe(true);
    const image = await screen.findByTestId("loupe-image");
    expect(image).toHaveAttribute("alt", "2.jpg");
  });

  it("leaves Enter to a button reached with Tab, but opens photos", async () => {
    await show(2);
    await fireEvent.click(tile(2));
    const split = screen.getByTestId("group-split");
    split.focus();
    expect(await press("Enter", {}, split)).toBe(false);
    expect(screen.queryByTestId("loupe")).toBeNull();
    tile(2).focus();
    expect(await press("Enter", {}, tile(2))).toBe(true);
    await screen.findByTestId("loupe");
  });

  it("selects every photo with Cmd+A, also those not loaded", async () => {
    await show(...Array.from({ length: 400 }, () => 4));
    // Nothing was clicked: this must work right after the start.
    expect(await press("a", cmd)).toBe(true);
    await waitFor(() =>
      expect(screen.getByTestId("selection-count")).toHaveTextContent(
        /^1,?600 selected$/,
      ),
    );
    await press("p");
    await waitFor(() => expect(setDecisions).toHaveBeenCalled());
    expect(setDecisions.mock.calls[0]![0]).toHaveLength(1600);

    await press("Escape");
    expect(screen.queryByTestId("selection-count")).toBeNull();
  });

  it("decides on everything, even before all of it is loaded", async () => {
    await show(...Array.from({ length: 400 }, () => 4));
    void press("a", cmd);
    void press("x");
    await waitFor(() => expect(setDecisions).toHaveBeenCalled());
    expect(setDecisions.mock.calls[0]![0]).toHaveLength(1600);
  });

  it("leaves the keys to a dialog above the library", async () => {
    await show(2);
    const help = document.createElement("div");
    help.setAttribute("role", "dialog");
    help.setAttribute("aria-modal", "true");
    document.body.append(help);
    await press("a", cmd);
    expect(selected()).toEqual([]);
    help.remove();
    await press("a", cmd);
    expect(selected()).toEqual([1, 2]);
  });

  it("leaves Cmd+A to a text field", async () => {
    await show(2);
    expect(await press("a", cmd, screen.getByTestId("search"))).toBe(false);
    expect(selected()).toEqual([]);
  });
});

describe("stacked series", () => {
  async function stack(...sizes: number[]) {
    await show(...sizes);
    await fireEvent.click(screen.getByTestId("toggle-stack"));
  }

  it("counts what is hidden and shows every photo when expanded", async () => {
    await stack(9, 1, 2);
    await waitFor(() => expect(ids()).toEqual([9, 10, 12]));
    expect(screen.queryByTestId("group-header")).toBeNull();
    const [badge] = screen.getAllByTestId("stack-toggle");
    expect(badge).toHaveTextContent(/^9$/);

    await fireEvent.click(badge!);
    await waitFor(() =>
      expect(ids()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12]),
    );
    expect(titles()).toEqual(["Series · 9 photos"]);
    await waitFor(() => expect(selected()).toEqual([9]));

    await fireEvent.click(screen.getByTestId("group-stack"));
    await waitFor(() => expect(ids()).toEqual([9, 10, 12]));
  });

  it("opens every photo of a stacked series from the loupe's ribbon", async () => {
    await stack(4, 1);
    await waitFor(() => expect(ids()).toEqual([4, 5]));
    await fireEvent.dblClick(tile(4));
    const frames = await screen.findAllByTestId("series-ribbon-frame");
    expect(frames).toHaveLength(4);
    await waitFor(() => {
      for (const frame of frames) expect(frame).toBeEnabled();
    });

    await fireEvent.click(frames[1]!);
    await waitFor(() =>
      expect(screen.getByTestId("loupe-image")).toHaveAttribute("alt", "2.jpg"),
    );
    // The series stays stacked, and the arrow keys go from stack to stack.
    expect(ids()).toEqual([4, 5]);
    expect(screen.getByTestId("loupe-position")).toHaveTextContent("1 / 2");
    expect(frames[1]).toHaveAttribute("aria-current", "true");

    // A decision is for the photo shown, not for the one on the stack.
    await press("p");
    await waitFor(() => expect(library.photo(2).flag).toBe("pick"));
    expect(library.photo(4).flag).toBe("unflagged");
    await waitFor(() =>
      expect(screen.getByTestId("loupe-pick")).toHaveAttribute(
        "aria-pressed",
        "true",
      ),
    );

    await fireEvent.click(screen.getAllByTestId("series-ribbon-frame")[3]!);
    await waitFor(() => expect(loupeShows()).toBe("4.jpg"));
    await fireEvent.click(screen.getAllByTestId("series-ribbon-frame")[0]!);
    await waitFor(() => expect(loupeShows()).toBe("1.jpg"));
    await press("ArrowRight");
    await waitFor(() => expect(loupeShows()).toBe("5.jpg"));
  });

  it("stays stacked on the way to Compare or Classic and back", async () => {
    await stack(4, 3, 1);
    await waitFor(() => expect(ids()).toEqual([4, 7, 8]));
    await fireEvent.click(tile(4));
    await press("v");
    await waitFor(() => expect(loupeShows()).toBe("4.jpg"));

    await press("c");
    await waitFor(() => expect(candidate()).toBe(1));
    await press("ArrowRight");
    await waitFor(() => expect(candidate()).toBe(2));
    await press("v");
    // Back on the stack: the photos behind it are not in the timeline.
    await waitFor(() => expect(loupeShows()).toBe("4.jpg"));
    expect(screen.queryByTestId("compare")).toBeNull();
    expect(ids()).toEqual([4, 7, 8]);
    expect(screen.getByTestId("loupe-position")).toHaveTextContent("1 / 3");

    // C goes on with the candidate it was on.
    await press("c");
    await waitFor(() => expect(candidate()).toBe(2));
    await press("C", { shiftKey: true });
    await screen.findByTestId("classic");
    await press("v");
    await waitFor(() => expect(loupeShows()).toBe("4.jpg"));
    expect(ids()).toEqual([4, 7, 8]);

    await press("ArrowRight");
    await waitFor(() => expect(loupeShows()).toBe("7.jpg"));
    await press("ArrowRight");
    await waitFor(() => expect(loupeShows()).toBe("8.jpg"));
    await press("Escape");
    expect(ids()).toEqual([4, 7, 8]);
    expect(selected()).toEqual([8]);
  });

  it("shows the candidate itself when its series is shown in full", async () => {
    await stack(3, 1);
    await fireEvent.click(await screen.findByTestId("stack-toggle"));
    await waitFor(() => expect(ids()).toEqual([1, 2, 3, 4]));
    await fireEvent.click(tile(3));
    await press("c");
    await waitFor(() => expect(candidate()).toBe(1));
    await press("v");
    await waitFor(() => expect(loupeShows()).toBe("1.jpg"));
    expect(screen.getByTestId("loupe-position")).toHaveTextContent("1 / 4");
  });

  it("stays on the stack when another photo becomes its best", async () => {
    await stack(3, 3);
    await waitFor(() => expect(ids()).toEqual([3, 6]));
    await fireEvent.click(tile(3));
    await press("c");
    await waitFor(() => expect(candidate()).toBe(1));
    // The candidate becomes the pick, and so the photo on the stack.
    await press("Enter");
    await waitFor(() => expect(library.photo(1).best_in_series).toBe(true));
    await press("v");
    await screen.findByTestId("loupe");
    emit({ type: "series_changed" } as AppEvent);
    await waitFor(() => expect(loupeShows()).toBe("1.jpg"));
    expect(ids()).toEqual([1, 6]);
    expect(selected()).toEqual([1]);

    // So does a photo of the stack opened from the ribbon.
    const frames = await screen.findAllByTestId("series-ribbon-frame");
    await waitFor(() => expect(frames[1]).toBeEnabled());
    await fireEvent.click(frames[1]!);
    await waitFor(() => expect(loupeShows()).toBe("2.jpg"));
    await press("b");
    await waitFor(() => expect(ids()).toEqual([2, 6]));
    expect(loupeShows()).toBe("2.jpg");
    await press("ArrowRight");
    await waitFor(() => expect(loupeShows()).toBe("6.jpg"));
    await press("ArrowLeft");
    await waitFor(() => expect(loupeShows()).toBe("2.jpg"));
  });

  it("keeps merged and split series stacked", async () => {
    await stack(3, 2);
    await waitFor(() => expect(ids()).toEqual([3, 5]));
    await fireEvent.click(tile(3));
    await fireEvent.click(tile(5), cmd);
    await press("m");
    await screen.findByTestId("regroup-notice");
    await waitFor(() => expect(ids()).toEqual([5]));
    await press("z", cmd);
    await waitFor(() => expect(ids()).toEqual([3, 5]));

    // Shown in full, both parts of a split series stay so.
    await fireEvent.click(screen.getAllByTestId("stack-toggle")[0]!);
    await waitFor(() => expect(ids()).toEqual([1, 2, 3, 5]));
    await fireEvent.click(screen.getByTestId("group-split"));
    await screen.findByTestId("regroup-notice");
    expect(ids()).toEqual([1, 2, 3, 5]);
  });

  it("explains which photos a filter hides", async () => {
    await show(3);
    await fireEvent.click(tile(1));
    await press("x");
    await waitFor(() => expect(library.photo(1).flag).toBe("reject"));
    await fireEvent.click(screen.getByTestId("toggle-stack"));
    await fireEvent.click(screen.getByRole("button", { name: /^Unflagged/ }));
    await waitFor(() => expect(ids()).toEqual([3]));
    await fireEvent.dblClick(tile(3));
    const frames = await screen.findAllByTestId("series-ribbon-frame");
    await waitFor(() => expect(frames[1]).toBeEnabled());
    expect(frames[0]).toBeDisabled();
    expect(frames[0]).toHaveAttribute(
      "title",
      "1.jpg: hidden by the current filters",
    );
  });
});
