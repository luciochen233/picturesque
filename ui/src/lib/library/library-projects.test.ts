import { describe, expect, it, vi } from "vitest";
import type { PhotoSummary, ProjectView, SeriesView } from "../api";
import { LibraryCursor } from "./library-cursor.svelte";
import { PhotoProjects } from "./library-projects.svelte";
import { Selection } from "./selection.svelte";

/** Series 1 (photos 1–3) and 4 (4, 5), and photo 6 in none. */
function setup({ stacked = false, expanded = [] as number[] } = {}) {
  const photos = [1, 1, 1, 4, 4, null].map(
    (series_id, i) => ({ id: i + 1, series_id }) as PhotoSummary,
  );
  const list = { photos, total: 6, ensureLoaded: async () => {} };
  const project = { id: 7, name: "Trip" } as ProjectView;
  const api = {
    photoSeries: vi.fn(async () => ({ photo_ids: [1, 2, 3] }) as SeriesView),
  };
  const takeOut = vi.fn(async () => [] as number[]);
  const selection = new Selection();
  const cursor = new LibraryCursor(list, selection, { photoSeries: vi.fn() });
  const fail = vi.fn();
  const during = vi.fn();
  let opened: ProjectView | null = project;
  const projects = new PhotoProjects(
    api,
    list,
    cursor,
    { stacked, expanded: new Set(expanded) },
    () => opened,
    { takeOut },
    () => ({ fail, during }),
  );
  const close = () => (opened = null);
  return { api, project, takeOut, selection, fail, during, projects, close };
}

describe("PhotoProjects", () => {
  it("asks for a project for the selected photos, or their series", async () => {
    const { selection, projects } = setup();
    await projects.add();
    expect(projects.adding).toBeNull();
    selection.set([1, 5]);
    await projects.add();
    expect(projects.adding).toEqual({ photoIds: [2, 6], wholeSeries: false });
    selection.clickRange(0, 2);
    await projects.add(true);
    expect(projects.adding).toEqual({ photoIds: [1, 2, 3], wholeSeries: true });
  });

  it("means whole series by stacks", async () => {
    const { selection, projects } = setup({ stacked: true });
    selection.set([2, 5]);
    await projects.add();
    expect(projects.adding).toEqual({ photoIds: [3, 6], wholeSeries: true });
    selection.set([5]);
    await projects.add();
    expect(projects.adding).toEqual({ photoIds: [6], wholeSeries: false });
  });

  it("does not mean the whole of a series shown in full beside a stack", async () => {
    const { api, selection, fail, projects } = setup({
      stacked: true,
      expanded: [4],
    });
    selection.set([2, 4]);
    await projects.add();
    expect(projects.adding).toEqual({
      photoIds: [3, 5, 1, 2],
      wholeSeries: false,
    });
    projects.adding = null;
    api.photoSeries.mockRejectedValueOnce(new Error("busy"));
    await projects.add();
    expect(projects.adding).toBeNull();
    expect(fail).toHaveBeenLastCalledWith("busy");
  });

  it("takes photos, or a whole series, out of the opened project", async () => {
    const { project, takeOut, selection, during, projects, close } = setup();
    selection.set([0, 1]);
    await projects.remove();
    expect(takeOut).toHaveBeenLastCalledWith(project, [1, 2], false);
    // Undo waits for it.
    expect(during).toHaveBeenCalledOnce();
    await projects.remove(true);
    expect(takeOut).toHaveBeenLastCalledWith(project, [1, 2], true);
    close();
    await projects.remove();
    expect(takeOut).toHaveBeenCalledTimes(2);
  });
});
