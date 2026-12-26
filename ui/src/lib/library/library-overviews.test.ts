import { describe, expect, it, vi } from "vitest";
import type { CalendarDay, PhotoQuery, ProjectView } from "../api";
import { Filters } from "./filters.svelte";
import type { LibrarySearch } from "./library-search.svelte";
import {
  LibraryOverviews,
  overviewQuery,
  type OverviewApi,
} from "./library-overviews.svelte";
import { LibraryViews } from "./library-views.svelte";

const project = (id: number, photos = 3) =>
  ({ id, name: `Trip ${id}`, photos }) as ProjectView;

function setup() {
  const api = {
    calendarDays: vi.fn(async (_?: PhotoQuery) => [] as CalendarDay[]),
    projects: vi.fn(async (_?: PhotoQuery) => [project(7), project(8)]),
  };
  const views = new LibraryViews();
  const filters = new Filters(null);
  const search = { searching: false, found: null } as unknown as LibrarySearch;
  const refresh = vi.fn();
  const overviews = new LibraryOverviews(
    api as unknown as OverviewApi,
    views,
    () => {},
    refresh,
  );
  const follow = () => overviews.follow(filters, search);
  return { api, views, filters, search, refresh, overviews, follow };
}

describe("overviewQuery", () => {
  it("is the filters', without the order and the stacks of the timeline", () => {
    const query: PhotoQuery = {
      min_rating: 3,
      sort: "captured_asc",
      collapse_series: true,
      expanded_series: [4],
    };
    expect(overviewQuery(query, null)).toEqual({ min_rating: 3 });
    expect(overviewQuery(query, [5, 2])).toEqual({
      min_rating: 3,
      photo_ids: [5, 2],
    });
    expect(query.sort).toBe("captured_asc");
  });
});

describe("LibraryOverviews", () => {
  it("loads what is looked at, and only when something changed", () => {
    const { api, views, filters, follow } = setup();
    follow();
    expect(api.calendarDays).not.toHaveBeenCalled();
    views.show("calendar");
    follow();
    follow();
    expect(api.calendarDays).toHaveBeenCalledExactlyOnceWith({});
    // The timeline's order is not the calendar's.
    filters.sort = "captured_asc";
    follow();
    expect(api.calendarDays).toHaveBeenCalledTimes(1);
    filters.minRating = 2;
    follow();
    expect(api.calendarDays).toHaveBeenLastCalledWith({ min_rating: 2 });

    // From day to day the calendar stays; back from there it is new.
    views.openDay("2026-10-12");
    follow();
    views.openDay("2026-10-11");
    follow();
    expect(api.calendarDays).toHaveBeenCalledTimes(3);
    views.back();
    follow();
    expect(api.calendarDays).toHaveBeenCalledTimes(4);
    expect(api.projects).not.toHaveBeenCalled();
  });

  it("waits for the results of a search", () => {
    const { api, views, search, follow } = setup();
    views.show("projects");
    search.searching = true;
    follow();
    expect(api.projects).not.toHaveBeenCalled();
    Object.assign(search, { searching: false, found: [5, 2] });
    follow();
    expect(api.projects).toHaveBeenCalledWith({ photo_ids: [5, 2] });
  });

  it("follows the opened project, and leaves it when it is gone", async () => {
    const { api, views, refresh, overviews, follow } = setup();
    views.openProject(project(7));
    follow();
    await vi.waitFor(() => expect(overviews.projects.list).toHaveLength(2));
    overviews.followProject();
    expect(views.project?.id).toBe(7);

    api.projects.mockResolvedValueOnce([project(7, 9)]);
    overviews.projectsChanged();
    expect(refresh).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(overviews.projects.list).toHaveLength(1));
    overviews.followProject();
    expect(views.project?.photos).toBe(9);

    api.projects.mockResolvedValueOnce([project(8)]);
    overviews.projectsChanged();
    await vi.waitFor(() => expect(overviews.projects.list![0]!.id).toBe(8));
    overviews.followProject();
    expect(views.project).toBeNull();
    expect(views.current).toBe("projects");
  });

  it("shows the photos of the opened project again when they changed", () => {
    const { views, refresh, overviews } = setup();
    overviews.projectChanged(project(7));
    expect(refresh).not.toHaveBeenCalled();
    views.openProject(project(7));
    overviews.projectChanged(project(8));
    expect(refresh).not.toHaveBeenCalled();
    overviews.projectChanged(project(7, 2));
    expect(refresh).toHaveBeenCalledOnce();
    expect(views.project?.photos).toBe(2);
  });

  it("shows the photos of a project filtered by again when they changed", () => {
    const { overviews, filters, refresh, follow } = setup();
    follow();
    overviews.projectChanged(project(8));
    overviews.projectGone();
    expect(refresh).not.toHaveBeenCalled();
    filters.project = { id: 7, title: "Trip 7" };
    follow();
    overviews.projectChanged(project(7));
    overviews.projectsChanged();
    expect(refresh).toHaveBeenCalledTimes(2);
    // The photos of a deleted project may be in none now.
    filters.project = "none";
    follow();
    overviews.projectGone();
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it("does not load projects nobody looked at when they change", () => {
    const { api, overviews } = setup();
    overviews.projectsChanged();
    overviews.reload();
    expect(api.projects).not.toHaveBeenCalled();
  });
});
