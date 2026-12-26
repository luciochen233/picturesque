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
import type { LibraryViewName } from "./library-views.svelte";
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
  const overview =
    (name: keyof FakeLibrary["overviews"]) =>
    (...args: unknown[]) =>
      (library.overviews[name] as (...args: unknown[]) => unknown)(...args);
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
    calendarDays: overview("calendarDays"),
    projects: overview("listProjects"),
    addToProject: overview("addToProject"),
    removeFromProject: overview("removeFromProject"),
    photoProjects: async () => [],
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

/** Shows a library, in the series view unless told otherwise. */
async function open(
  fake: FakeLibrary,
  view: LibraryViewName = "series",
): Promise<void> {
  library = fake;
  localStorage.setItem("picturesque.library.view", view);
  render(LibraryView);
  await screen.findByTestId("library-views");
}

/** Shows a library whose series have these sizes. */
async function show(...sizes: number[]) {
  await open(new FakeLibrary(sizes));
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
const focused = () =>
  ids(tiles().filter((e) => e.classList.contains("focused")));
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

  it("merges the selection with M or its button, and says so", async () => {
    await show(3, 1, 2);
    const merge = screen.getByTestId("merge-series");
    expect(merge).toBeDisabled();
    expect(merge).toHaveAttribute(
      "title",
      expect.stringMatching(/two or more series/),
    );
    await fireEvent.click(tile(4));
    await fireEvent.click(tile(1), cmd);
    expect(merge).toBeEnabled();
    expect(await press("m")).toBe(true);
    await waitFor(() =>
      expect(screen.getByTestId("regroup-notice")).toHaveTextContent("4.jpg"),
    );
    expect(titles()).toEqual(["Series · 4 photos", "Series · 2 photos"]);
    // The current photo stays the current one.
    expect(focused()).toEqual([1]);
    expect(merge).toBeDisabled();

    await fireEvent.click(tile(6), cmd);
    await fireEvent.click(merge);
    await waitFor(() => expect(titles()).toEqual(["Series · 6 photos"]));
    expect(focused()).toEqual([6]);
  });

  it("merges two neighbouring cards from the gap between them", async () => {
    await show(2, 2, 1, 2);
    // Not across the single photo, and exactly those two.
    const [between, ...others] = screen.getAllByTestId("merge-between");
    expect(others).toEqual([]);
    await fireEvent.click(tile(7));
    await fireEvent.click(between!);
    await waitFor(() =>
      expect(library.series).toEqual([[1, 2, 3, 4], [5], [6, 7]]),
    );
    await screen.findByTestId("regroup-notice");
    expect(selected()).toEqual([7]);
    await press("z", cmd);
    await waitFor(() => expect(library.series).toHaveLength(4));
    expect(selected()).toEqual([7]);
  });

  it("splits before the current photo, again and again", async () => {
    localStorage.setItem("picturesque.library.sort", "captured_asc");
    await show(6, 1);
    const split = screen.getByTestId("split-series");
    const why = () => split.getAttribute("title");
    expect(split).toBeDisabled();
    expect(why()).toBe("Select the photo that should start the new series");
    await fireEvent.click(tile(7));
    expect(why()).toMatch(/in no series/);
    await fireEvent.click(tile(1));
    expect(why()).toMatch(/already starts/);

    await fireEvent.click(tile(3));
    expect(split).toBeEnabled();
    await fireEvent.click(split);
    const notice = await screen.findByTestId("regroup-notice");
    expect(notice).toHaveTextContent(/2\.jpg.*6\.jpg/);
    expect(titles()).toEqual(["Series · 2 photos", "Series · 4 photos"]);
    expect(screen.getAllByTestId("group-edited")).toHaveLength(2);
    // The photo that starts the new series stays the current one.
    expect(selected()).toEqual([3]);
    expect(split).toBeDisabled();

    await press("ArrowRight");
    await press("ArrowRight");
    expect(selected()).toEqual([5]);
    // The key does the same as the buttons.
    expect(await press("s")).toBe(true);
    await waitFor(() =>
      expect(library.series).toEqual([[1, 2], [3, 4], [5, 6], [7]]),
    );
    await screen.findByTestId("regroup-notice");
    await press("s");
    expect(screen.getByTestId("regroup-notice")).toHaveTextContent(
      /already starts/,
    );
    // J is the way back.
    await press("j");
    await waitFor(() =>
      expect(library.series).toEqual([[1, 2], [3, 4, 5, 6], [7]]),
    );
    expect(selected()).toEqual([5]);
  });

  it("splits from the header of the current photo's series, and undoes it", async () => {
    await show(5, 2);
    const [first, second] = screen.getAllByTestId("group-split");
    expect(first).toBeDisabled();
    await fireEvent.click(tile(4));
    expect(first).toBeEnabled();
    expect(second).toBeDisabled();
    await fireEvent.click(first!);
    await screen.findByTestId("regroup-notice");
    expect(library.series).toEqual([
      [1, 2, 3],
      [4, 5],
      [6, 7],
    ]);

    await fireEvent.click(screen.getByTestId("regroup-undo"));
    await waitFor(() =>
      expect(titles()).toEqual(["Series · 5 photos", "Series · 2 photos"]),
    );
    expect(screen.queryByTestId("regroup-notice")).toBeNull();
    expect(screen.queryByTestId("group-edited")).toBeNull();
    expect(selected()).toEqual([4]);
  });

  it("shows where a split will cut while its button is pointed at", async () => {
    await show(4);
    const split = screen.getByTestId("split-series");
    const line = () => screen.queryByTestId("cut-line");
    await fireEvent.pointerEnter(split.parentElement!);
    expect(line()).toBeNull();
    await fireEvent.click(tile(3));
    expect(line()).toBeInTheDocument();
    // In front of that photo, in its row.
    expect(line()!.parentElement).toContainElement(tile(3));
    await fireEvent.pointerLeave(split.parentElement!);
    expect(line()).toBeNull();
    await fireEvent.pointerEnter(split.parentElement!);
    await fireEvent.click(split);
    await screen.findByTestId("regroup-notice");
    // The photo starts its series now: there is nothing to cut.
    expect(line()).toBeNull();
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
      "menu-add-to-project",
      "menu-split-before",
      "menu-merge-next",
    ]);

    await fireEvent.click(screen.getByTestId("menu-split-before"));
    await waitFor(() => expect(library.series).toEqual([[1], [2, 3], [4, 5]]));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("splits a selected photo's series, and keeps that photo current", async () => {
    await show(5);
    await fireEvent.click(tile(5));
    await fireEvent.click(tile(3), cmd);
    await fireEvent.click(tile(2), cmd);
    await fireEvent.contextMenu(tile(3));
    expect(selected()).toEqual([2, 3, 5]);
    await fireEvent.click(screen.getByTestId("menu-split-before"));
    await waitFor(() =>
      expect(library.series).toEqual([
        [1, 2],
        [3, 4, 5],
      ]),
    );
    await screen.findByTestId("regroup-notice");
    expect(focused()).toEqual([3]);
    expect(selected()).toEqual([2, 3, 5]);
  });

  it("returns a photo left alone by a split to the automatic grouping", async () => {
    await show(2, 1);
    await fireEvent.click(tile(2));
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

  it("counts the matches in a stack, and stacks them again", async () => {
    const fake = new FakeLibrary([9, 2]);
    // The best photo of the first series, 9, is not among the picks.
    const pick = (photo_id: number) => ({ photo_id, flag: "pick" as const });
    await fake.api.setDecisions([2, 4, 5].map(pick));
    await open(fake);
    await fireEvent.click(screen.getByTestId("toggle-stack"));
    await fireEvent.click(screen.getByRole("button", { name: /^Picks/ }));
    await waitFor(() => expect(ids()).toEqual([5]));
    expect(screen.getByTestId("stack-toggle")).toHaveTextContent(/^3 of 9$/);
    await fireEvent.click(screen.getByTestId("stack-toggle"));
    await waitFor(() => expect(ids()).toEqual([2, 4, 5]));
    await fireEvent.click(screen.getByTestId("stack-toggle"));
    await waitFor(() => expect(ids()).toEqual([5]));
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

    // Stacked, there is no telling where to cut.
    await fireEvent.click(tile(3));
    expect(screen.getByTestId("split-series")).toBeDisabled();
    // Shown in full, both parts of a split series stay so.
    await fireEvent.click(screen.getAllByTestId("stack-toggle")[0]!);
    await waitFor(() => expect(ids()).toEqual([1, 2, 3, 5]));
    await fireEvent.click(tile(2));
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

describe("the four views", () => {
  const view = (name: LibraryViewName) => screen.getByTestId(`view-${name}`);
  /** The day in the calendar's month, once it is loaded. */
  const day = async (date: string) =>
    waitFor(() => {
      const found = document.querySelector<HTMLElement>(
        `[data-testid=calendar-day][data-day="${date}"]`,
      );
      expect(found).not.toBeNull();
      return found!;
    });
  const chosen = () =>
    within(screen.getByTestId("library-views"))
      .getAllByRole("button", { pressed: true })
      .map((e) => e.textContent?.trim());

  it("starts with every photo in one grid, at its own time", async () => {
    // The series overlap: 1 and 2 were taken around 3 and 4.
    library = new FakeLibrary([2, 2, 1], { taken: [1, 3, 4, 2, 5] });
    render(LibraryView);
    await waitFor(() => expect(ids()).toEqual([1, 3, 4, 2, 5]));
    expect(chosen()).toEqual(["Photos"]);
    for (const id of ["series-card", "group-header", "series-frame"])
      expect(screen.queryByTestId(id)).toBeNull();
    // Merging and splitting belong to the views that show series.
    expect(screen.queryByTestId("merge-series")).toBeNull();
    expect(screen.queryByTestId("split-series")).toBeNull();
    expect(screen.getAllByTestId("day-header")).toHaveLength(1);

    await fireEvent.click(view("series"));
    await waitFor(() =>
      expect(titles()).toEqual(["Series · 2 photos", "Series · 2 photos"]),
    );
    expect(ids()).toEqual([1, 2, 3, 4, 5]);
    cleanup();

    // Remembered for the next start.
    render(LibraryView);
    await waitFor(() => expect(titles()).toHaveLength(2));
    expect(chosen()).toEqual(["Series"]);
  });

  it("keeps the current photo between Photos and Series", async () => {
    await open(
      new FakeLibrary([3, 3], { taken: [1, 4, 2, 5, 3, 6] }),
      "photos",
    );
    await waitFor(() => expect(ids()).toEqual([1, 4, 2, 5, 3, 6]));
    await fireEvent.click(tile(2));
    await press("2", cmd);
    await waitFor(() => expect(focused()).toEqual([2]));
    expect(ids()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(selected()).toEqual([2]);

    await fireEvent.click(tile(5), cmd);
    await press("1", cmd);
    await waitFor(() => expect(focused()).toEqual([5]));
    expect(ids()).toEqual([1, 4, 2, 5, 3, 6]);
    expect(selected()).toEqual([2, 5]);

    // Two changes at once, before the first one is done.
    await press("2", cmd);
    await press("1", cmd);
    await waitFor(() => expect(focused()).toEqual([5]));
    expect(selected()).toEqual([2, 5]);
  });

  it("keeps the order chosen in Photos, which Series cannot show", async () => {
    await open(new FakeLibrary([2, 1]), "photos");
    const sort = () => screen.getByTestId<HTMLSelectElement>("sort");
    await waitFor(() => expect(tiles()).toHaveLength(3));
    expect(sort().options).toHaveLength(4);
    await fireEvent.change(sort(), { target: { value: "quality_desc" } });
    await fireEvent.click(view("series"));
    await waitFor(() => expect(titles()).toHaveLength(1));
    expect(sort().options).toHaveLength(2);
    expect(sort().value).toBe("captured_desc");
    await fireEvent.click(view("photos"));
    expect(sort().value).toBe("quality_desc");
  });

  it("shows the days, a day, and the days again with Escape", async () => {
    const [first, second] = ["2026-10-12", "2026-10-11"];
    await open(new FakeLibrary([2, 3], { days: [first, second] }), "photos");
    await waitFor(() => expect(tiles()).toHaveLength(5));
    await press("3", cmd);
    await screen.findByTestId("calendar");
    expect(screen.queryByTestId("timeline")).toBeNull();
    // Keys for photos do nothing while there are none on screen.
    await press("p");
    await press(" ");
    await press("a", cmd);
    expect(setDecisions).not.toHaveBeenCalled();
    expect(screen.queryByTestId("loupe")).toBeNull();

    await fireEvent.click(await day(second));
    await waitFor(() => expect(ids()).toEqual([3, 4, 5]));
    expect(screen.getByTestId("day-title")).toHaveTextContent("October 11");
    expect(titles()).toEqual(["Series · 3 photos"]);

    await fireEvent.click(tile(4));
    await press("Escape");
    expect(selected()).toEqual([]);
    expect(screen.getByTestId("day-bar")).toBeInTheDocument();
    await press("Escape");
    // The calendar starts again where it was left.
    await screen.findByTestId("calendar");
    await waitFor(async () => expect(await day(second)).toHaveFocus());

    // From day to day, without going back.
    await fireEvent.click(await day(second));
    await fireEvent.click(await screen.findByTestId("day-next"));
    await waitFor(() => expect(ids()).toEqual([1, 2]));
    expect(screen.getByTestId("day-title")).toHaveTextContent("October 12");
    // One grid instead of sections, for days and projects alike.
    await fireEvent.click(screen.getByTestId("day-sections"));
    await waitFor(() => expect(titles()).toEqual([]));
    expect(screen.queryByTestId("merge-series")).toBeNull();
  });

  it("filters the days too", async () => {
    const [first, second] = ["2026-10-12", "2026-10-11"];
    await open(new FakeLibrary([1, 1], { days: [first, second] }), "calendar");
    await day(second);
    await library.api.setDecisions([{ photo_id: 1, flag: "pick" }]);
    await fireEvent.click(screen.getByRole("button", { name: /^Picks/ }));
    await waitFor(() =>
      expect(
        document.querySelector(
          `[data-testid=calendar-day][data-day="${second}"]`,
        ),
      ).toBeNull(),
    );
    await day(first);
  });

  it("shows a project, and takes photos out of it", async () => {
    await open(
      new FakeLibrary([2, 2, 1], { projects: { 7: [1, 2, 5] } }),
      "projects",
    );
    await fireEvent.click(await screen.findByText("Project 7"));
    await waitFor(() => expect(ids()).toEqual([1, 2, 5]));

    await fireEvent.contextMenu(tile(5));
    await fireEvent.click(screen.getByTestId("menu-remove-from-project"));
    await waitFor(() => expect(ids()).toEqual([1, 2]));
    await press("z", cmd);
    await waitFor(() => expect(ids()).toEqual([1, 2, 5]));

    // The header stands for the whole series.
    await fireEvent.contextMenu(screen.getByTestId("group-title"));
    await fireEvent.click(screen.getByTestId("menu-remove-from-project"));
    await waitFor(() => expect(ids()).toEqual([5]));
  });

  it("takes whole stacks out of a project, and undoes each step once", async () => {
    const all = [1, 2, 3, 4, 5];
    await open(
      new FakeLibrary([3, 1, 1], { projects: { 7: all } }),
      "projects",
    );
    await fireEvent.click(await screen.findByText("Project 7"));
    await fireEvent.click(await screen.findByTestId("toggle-stack"));
    await waitFor(() => expect(ids()).toEqual([3, 4, 5]));
    await fireEvent.click(tile(5));
    await fireEvent.click(screen.getByTestId("project-take-out"));
    await waitFor(() => expect(library.projects[7]).toEqual([1, 2, 3, 4]));
    await waitFor(() => expect(ids()).toEqual([3, 4]));

    // The stack stands for its three photos.
    const inProject = () => [...library.projects[7]!].sort((a, b) => a - b);
    await fireEvent.click(tile(3));
    await fireEvent.click(screen.getByTestId("project-take-out"));
    await waitFor(() => expect(library.projects[7]).toEqual([4]));

    // The message's Undo undoes that; the key then undoes the one before.
    await fireEvent.click(await screen.findByTestId("project-undo"));
    await waitFor(() => expect(inProject()).toEqual([1, 2, 3, 4]));
    await press("z", cmd);
    await waitFor(() => expect(inProject()).toEqual(all));
  });

  it("goes back when the opened project is gone, and says when it is empty", async () => {
    await open(
      new FakeLibrary([2], { projects: { 7: [1], 8: [] } }),
      "projects",
    );
    await fireEvent.click(await screen.findByText("Project 8"));
    expect(await screen.findByTestId("no-match")).toHaveTextContent(
      "There are no photos here.",
    );
    expect(screen.getByTestId("project-bar")).toBeInTheDocument();
    delete library.projects[8];
    emit({ type: "projects_changed", projects: 1 });
    await screen.findByTestId("projects");
    expect(screen.queryByTestId("project-bar")).toBeNull();
  });

  it("puts photos into a project, says so, and undoes it", async () => {
    await open(new FakeLibrary([3, 1], { projects: { 7: [1] } }), "photos");
    const add = screen.getByTestId("add-to-project-open");
    expect(add).toBeDisabled();
    await waitFor(() => expect(tiles()).toHaveLength(4));
    await fireEvent.click(tile(2));
    await fireEvent.click(tile(4), cmd);
    await fireEvent.click(add);
    const dialog = await screen.findByTestId("add-to-project");
    expect(dialog).toHaveTextContent("2 photos chosen");
    // Its keys are not for the photos below.
    await press("x");
    expect(setDecisions).not.toHaveBeenCalled();
    const row = await within(dialog).findByRole("checkbox", {
      name: /Project 7/,
    });
    await waitFor(() => expect(row).toBeEnabled());
    await fireEvent.click(row);
    await waitFor(() =>
      expect(screen.getByTestId("add-to-project-status")).toHaveTextContent(
        "2 photos added to “Project 7”.",
      ),
    );
    await fireEvent.click(screen.getByTestId("add-to-project-done"));
    expect(screen.queryByTestId("add-to-project")).toBeNull();
    expect(library.projects[7]).toEqual([1, 2, 4]);
    await press("z", cmd);
    await waitFor(() => expect(library.projects[7]).toEqual([1]));
  });

  it("filters by project in every view, and follows its photos", async () => {
    await open(
      new FakeLibrary([3, 2], { projects: { 4: [1, 2, 4], 5: [2] } }),
      "photos",
    );
    const filter = await screen.findByTestId("filter-project");
    await fireEvent.change(filter, { target: { value: "4" } });
    await waitFor(() => expect(ids()).toEqual([1, 2, 4]));
    await fireEvent.change(filter, { target: { value: "none" } });
    await waitFor(() => expect(ids()).toEqual([3, 5]));

    // A photo that joins a project is in none no more.
    await library.overviews.addToProject(5, [3]);
    emit({ type: "projects_changed", projects: 2 });
    await waitFor(() => expect(ids()).toEqual([5]));
  });

  it("shows one notice at a time, the newest", async () => {
    const all = [1, 2, 3, 4, 5];
    await open(new FakeLibrary([4, 1], { projects: { 7: all } }), "projects");
    await fireEvent.click(await screen.findByText("Project 7"));
    await waitFor(() => expect(tiles()).toHaveLength(5));
    await fireEvent.click(tile(5));
    await fireEvent.click(screen.getByTestId("project-take-out"));
    await screen.findByTestId("project-notice");
    await waitFor(() => expect(ids()).toEqual([1, 2, 3, 4]));

    await fireEvent.click(tile(3));
    await press("s");
    await screen.findByTestId("regroup-notice");
    expect(screen.queryByTestId("project-notice")).toBeNull();
    await fireEvent.click(tile(4));
    await fireEvent.click(screen.getByTestId("project-take-out"));
    await screen.findByTestId("project-notice");
    expect(screen.queryByTestId("regroup-notice")).toBeNull();
    // A decision makes the message's Undo a thing of the past.
    await press("p");
    await waitFor(() =>
      expect(screen.queryByTestId("project-notice")).toBeNull(),
    );
  });

  it.each<[LibraryViewName, string | null]>([
    ["photos", null],
    ["series", null],
    ["calendar", "calendar-day"],
    ["projects", "project-open"],
  ])("keeps series stacked in %s, to Compare and back", async (name, opens) => {
    const all = [1, 2, 3, 4, 5];
    await open(new FakeLibrary([3, 2], { projects: { 7: all } }), name);
    if (opens) await fireEvent.click(await screen.findByTestId(opens));
    await waitFor(() => expect(ids()).toEqual(all));
    await fireEvent.click(screen.getByTestId("toggle-stack"));
    await waitFor(() => expect(ids()).toEqual([3, 5]));
    await fireEvent.click(tile(3));
    await press("c");
    await waitFor(() => expect(candidate()).toBe(1));
    await press("v");
    await waitFor(() => expect(loupeShows()).toBe("3.jpg"));
    await press("c");
    await waitFor(() => expect(candidate()).toBe(1));
    await press("Escape");
    expect(ids()).toEqual([3, 5]);
    expect(screen.getByTestId("toggle-stack")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});
