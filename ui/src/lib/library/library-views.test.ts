import { describe, expect, it } from "vitest";
import type { ProjectView } from "../api";
import { LIBRARY_VIEWS, LibraryViews } from "./library-views.svelte";

/** Storage in memory. */
function storage(saved: Record<string, string> = {}) {
  return {
    saved,
    getItem: (key: string) => saved[key] ?? null,
    setItem: (key: string, value: string) => void (saved[key] = value),
  };
}

const project = (id: number) => ({ id, name: `Trip ${id}` }) as ProjectView;

describe("LibraryViews", () => {
  it("starts with the photos, and remembers the view and the sections", () => {
    const store = storage();
    const views = new LibraryViews(store);
    expect(views.current).toBe("photos");
    expect(views.sections).toBe(true);

    views.show("series");
    views.setSections(false);
    const again = new LibraryViews(store);
    expect(again.current).toBe("series");
    expect(again.sections).toBe(false);

    // Of an opened day only the calendar is remembered.
    again.openDay("2026-10-12");
    expect(new LibraryViews(store)).toMatchObject({
      current: "calendar",
      day: null,
    });
  });

  it("ignores what it cannot read", () => {
    const odd = storage({ "picturesque.library.view": "map" });
    expect(new LibraryViews(odd).current).toBe("photos");
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    const views = new LibraryViews(broken);
    views.show("projects");
    expect(views.current).toBe("projects");
  });

  it("shows an overview until a day or a project is opened", () => {
    const views = new LibraryViews();
    for (const view of LIBRARY_VIEWS) {
      views.show(view);
      expect(views.opened).toBe(false);
      expect(views.browsing).toBe(view === "photos" || view === "series");
      expect(views.scope).toBe("all");
    }

    views.openDay("2026-10-12");
    expect(views).toMatchObject({ current: "calendar", browsing: true });
    expect(views.scope).toBe("day 2026-10-12");
    views.openProject(project(7));
    expect(views).toMatchObject({ current: "projects", browsing: true });
    expect(views.scope).toBe("project 7");
  });

  it("goes back to the overview, and remembers the day", () => {
    const views = new LibraryViews();
    expect(views.back()).toBe(false);
    views.openDay("2026-10-12");
    expect(views.back()).toBe(true);
    expect(views).toMatchObject({ browsing: false, lastDay: "2026-10-12" });

    // Another view in between leaves the day open; choosing the calendar
    // once more leads to its overview.
    views.openDay("2026-10-11");
    views.show("photos");
    expect(views.scope).toBe("all");
    expect(views.back()).toBe(false);
    views.show("calendar");
    expect(views.day).toBe("2026-10-11");
    views.show("calendar");
    expect(views.day).toBeNull();
  });

  it("leaves the opened project alone when going back to the calendar", () => {
    const views = new LibraryViews();
    views.openProject(project(7));
    views.openDay("2026-10-12");
    views.show("calendar");
    views.show("projects");
    expect(views.project?.id).toBe(7);
  });

  it("asks for every photo at its own time in Photos, in any order", () => {
    const views = new LibraryViews();
    expect(views.grouped).toBe(false);
    expect(views.query({ min_rating: 3 })).toEqual({
      min_rating: 3,
      flat: true,
    });
    expect(views.query({ sort: "captured_asc" })).toEqual({
      sort: "captured_asc",
      flat: true,
    });
    // These orders have no days to put the photos in.
    for (const sort of ["imported_desc", "quality_desc"] as const)
      expect(views.query({ sort })).toEqual({ sort });
  });

  it("asks for capture order where series are shown apart", () => {
    const views = new LibraryViews();
    views.show("series");
    expect(views.grouped).toBe(true);
    expect(views.query({})).toEqual({});
    expect(views.query({ sort: "quality_desc", lens: "50mm" })).toEqual({
      lens: "50mm",
    });
    expect(views.query({ sort: "captured_asc" })).toEqual({
      sort: "captured_asc",
    });
    expect(views.sort("quality_desc")).toBe("captured_desc");
    views.show("photos");
    expect(views.sort("quality_desc")).toBe("quality_desc");
  });

  it("asks for the photos of the opened day or project only", () => {
    const views = new LibraryViews();
    views.openDay("2026-10-12");
    // The day wins over the dates of the filters.
    expect(views.query({ from: "2026-01-01", collapse_series: true })).toEqual({
      from: "2026-10-12",
      to: "2026-10-12",
      collapse_series: true,
    });
    views.setSections(false);
    expect(views.query({})).toEqual({
      from: "2026-10-12",
      to: "2026-10-12",
      flat: true,
    });

    views.openProject(project(7));
    expect(views.query({ from: "2026-01-01" })).toEqual({
      from: "2026-01-01",
      projects: [7],
      flat: true,
    });
    // Those also in the project filtered by.
    expect(views.query({ projects: [9] }).projects).toEqual([7, 9]);
    expect(views.query({ projects: [7] }).projects).toEqual([7]);
    views.show("photos");
    expect(views.query({})).toEqual({ flat: true });
  });
});
