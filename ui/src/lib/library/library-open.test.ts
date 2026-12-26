import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeLibrary } from "./fake-library";
import type { LibraryViewName } from "./library-views.svelte";
import LibraryView from "./LibraryView.svelte";

let library: FakeLibrary;
const searchPhotos = vi.fn();
vi.mock("../api", async (original) => {
  const never = () => new Promise(() => {});
  return {
    ...(await original<typeof import("../api")>()),
    queryPhotos: (...a: [never]) => library.api.queryPhotos(...a),
    photoFacets: (...a: [never]) => library.api.photoFacets(...a),
    photoGroups: (...a: [never]) => library.api.photoGroups(...a),
    photoSeries: (...a: [never]) => library.api.photoSeries(...a),
    calendarDays: (...a: [never]) => library.overviews.calendarDays(...a),
    projects: (...a: [never]) => library.overviews.listProjects(...a),
    photoProjects: async () => [],
    searchPhotos: (text: string) => searchPhotos(text),
    onAppEvent: () => () => {},
    analysisStatus: never,
    sidecarStatus: never,
    getPhoto: never,
    criticStatus: never,
  };
});

/** Whether the library is on screen: jsdom lays nothing out. */
let onScreen: boolean;
beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  onScreen = true;
  vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockImplementation(
    () => (onScreen ? document.body : null),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Shows a library; `filters` are those of the session. */
async function show(
  fake: FakeLibrary,
  view: LibraryViewName = "photos",
  filters: object = {},
) {
  library = fake;
  localStorage.setItem("picturesque.library.view", view);
  sessionStorage.setItem(
    "picturesque.library.filters",
    JSON.stringify(filters),
  );
  const { component } = render(LibraryView);
  await screen.findByTestId("library-views");
  return component;
}

const inLoupe = () =>
  screen.queryByTestId("loupe-image")?.getAttribute("alt") ?? null;
const position = () => screen.getByTestId("loupe-position").textContent;
const notice = () => screen.queryByTestId("regroup-notice")?.textContent;
const pressed = (view: LibraryViewName) =>
  screen.getByTestId(`view-${view}`).getAttribute("aria-pressed") === "true";
/** The current photos of the timeline, once the loupe is closed. */
async function leave(): Promise<number[]> {
  await fireEvent.keyDown(document.body, { key: "Escape" });
  await waitFor(() => expect(inLoupe()).toBeNull());
  return [
    ...document.querySelectorAll<HTMLElement>("button.tile[aria-pressed=true]"),
  ].map((tile) => Number(tile.dataset.photoId));
}

const DAYS = ["2026-10-12", "2026-10-10", "2026-10-08"];

describe("opening a photo from another tab", () => {
  it.each(["photos", "series"] as const)(
    "opens it in the %s view, and leaves the user there",
    async (view) => {
      const { openPhoto } = await show(new FakeLibrary([3, 1, 2]), view);
      await openPhoto(5);
      await waitFor(() => expect(inLoupe()).toBe("5.jpg"));
      expect(pressed(view)).toBe(true);
      expect(notice()).toBeUndefined();
      expect(await leave()).toEqual([5]);
    },
  );

  it("opens the photo itself, not the one on top of its stack", async () => {
    const { openPhoto } = await show(new FakeLibrary([1, 4]), "photos", {
      stacked: true,
    });
    await openPhoto(3);
    await waitFor(() => expect(inLoupe()).toBe("3.jpg"));
    // The series stays stacked; its best photo, 5, is on top.
    expect(position()).toBe("2 / 2");
    expect(await leave()).toEqual([5]);
  });

  it("finds a photo far down that is not loaded yet", async () => {
    const many = Array.from({ length: 1500 }, () => 1);
    const { openPhoto } = await show(new FakeLibrary(many));
    await openPhoto(1450);
    await waitFor(() => expect(inLoupe()).toBe("1450.jpg"));
    expect(position()).toBe("1450 / 1500");
  });

  it("clears filters that hide the photo, and says so while it is shown", async () => {
    const { openPhoto } = await show(new FakeLibrary([1, 1, 1]), "photos", {
      flags: ["pick"],
    });
    await screen.findByTestId("no-match");
    await openPhoto(2);
    await waitFor(() => expect(inLoupe()).toBe("2.jpg"));
    expect(position()).toBe("2 / 3");
    expect(notice()).toMatch(/filters.*cleared/);
    expect(await leave()).toEqual([2]);
    expect(notice()).toBeUndefined();
    expect(screen.queryByTestId("clear-filters")).toBeNull();
  });

  it("keeps filters that let the photo through", async () => {
    const { openPhoto } = await show(
      new FakeLibrary([1, 1, 1], { days: DAYS }),
      "photos",
      { from: "2026-10-09" },
    );
    await openPhoto(2);
    await waitFor(() => expect(inLoupe()).toBe("2.jpg"));
    expect(position()).toBe("2 / 2");
    expect(notice()).toBeUndefined();
  });

  it("clears a search that did not find the photo, but not one that did", async () => {
    searchPhotos.mockResolvedValue([{ photo_id: 3 }, { photo_id: 1 }]);
    const { openPhoto } = await show(new FakeLibrary([1, 1, 1]), "photos", {
      search: "black dog",
    });
    await openPhoto(1);
    await waitFor(() => expect(inLoupe()).toBe("1.jpg"));
    expect(position()).toBe("2 / 2");
    expect(notice()).toBeUndefined();
    await leave();

    await openPhoto(2);
    await waitFor(() => expect(inLoupe()).toBe("2.jpg"));
    expect(position()).toBe("2 / 3");
    expect(notice()).toMatch(/cleared/);
    expect(screen.getByTestId("search")).toHaveValue("");
  });

  it("opens the photo's day in the calendar", async () => {
    const { openPhoto } = await show(
      new FakeLibrary([1, 2, 1], { days: DAYS }),
      "calendar",
    );
    await openPhoto(3);
    await waitFor(() => expect(inLoupe()).toBe("3.jpg"));
    expect(position()).toBe("2 / 2");
    // Another day than the one open now.
    await leave();
    await openPhoto(4);
    await waitFor(() => expect(inLoupe()).toBe("4.jpg"));
    expect(position()).toBe("1 / 1");
    expect(pressed("calendar")).toBe(true);
    expect(await leave()).toEqual([4]);
  });

  it("shows a photo without a date among all photos", async () => {
    const fake = new FakeLibrary([1, 1]);
    const photo = fake.photo.bind(fake);
    fake.photo = (id) => ({ ...photo(id), ...(id === 2 && { day: null }) });
    const { openPhoto } = await show(fake, "calendar");
    await openPhoto(2);
    await waitFor(() => expect(inLoupe()).toBe("2.jpg"));
    expect(pressed("photos")).toBe(true);
  });

  it("stays in the opened project that has the photo, else shows all", async () => {
    const { openPhoto } = await show(
      new FakeLibrary([1, 1, 1], { projects: { 7: [1, 3] } }),
      "projects",
    );
    await fireEvent.click(await screen.findByTestId("project-open"));
    await openPhoto(3);
    await waitFor(() => expect(inLoupe()).toBe("3.jpg"));
    expect(position()).toBe("2 / 2");
    expect(pressed("projects")).toBe(true);
    await leave();

    await openPhoto(2);
    await waitFor(() => expect(inLoupe()).toBe("2.jpg"));
    expect(position()).toBe("2 / 3");
    expect(pressed("photos")).toBe(true);
    expect(notice()).toBeUndefined();
  });

  it("says when the photo is gone, and shows no other one", async () => {
    const { openPhoto } = await show(new FakeLibrary([2, 1]), "photos", {
      from: "2026-01-01",
    });
    await openPhoto(99);
    expect(notice()).toMatch(/no longer in the library/);
    expect(inLoupe()).toBeNull();
    // The filters did nothing wrong.
    expect(screen.getByTestId("clear-filters")).toBeInTheDocument();
  });

  it("says why when the photo cannot be asked for", async () => {
    const { openPhoto } = await show(new FakeLibrary([1]));
    vi.spyOn(library.api, "queryPhotos").mockRejectedValue(new Error("busy"));
    await openPhoto(1);
    expect(notice()).toMatch(/busy/);
    expect(inLoupe()).toBeNull();
  });

  it("does not open over what the user went on to", async () => {
    const { openPhoto } = await show(new FakeLibrary([1, 1, 1]));
    // The photo asked for last wins.
    await Promise.all([openPhoto(1), openPhoto(3)]);
    await waitFor(() => expect(inLoupe()).toBe("3.jpg"));
    await leave();
    // On another tab by then.
    const opening = openPhoto(2);
    onScreen = false;
    await opening;
    expect(inLoupe()).toBeNull();
  });
});
