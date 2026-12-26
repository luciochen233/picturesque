import { describe, expect, it, vi } from "vitest";
import type { ProjectMembership, ProjectView } from "../api";
import { FakeHistory, FakeProjects } from "./projects-fake";
import { Projects } from "./projects.svelte";

async function setup() {
  const backend = new FakeProjects();
  backend.has(
    { name: null, place: "Lisbon", first_day: "2026-05-03", suggested: true },
    [7, 8],
  );
  backend.has({ name: "Wedding" }, [1, 9]);
  const history = new FakeHistory();
  const onchanged = vi.fn();
  const projects = new Projects(backend.api, history.record, onchanged);
  await projects.load({});
  return { backend, history, onchanged, projects };
}

const names = (projects: Projects) => projects.list?.map((p) => p.name);
const [LISBON, WEDDING] = [1, 2];
const find = (projects: Projects, id: number): ProjectView =>
  projects.list!.find((p) => p.id === id)!;

describe("Projects", () => {
  it("tells the user's projects from the suggested ones", async () => {
    const { projects } = await setup();
    expect(projects.mine.map((p) => p.id)).toEqual([WEDDING]);
    expect(projects.suggested.map((p) => p.id)).toEqual([LISBON]);
  });

  it("makes a project, takes it back and makes it again", async () => {
    const { backend, history, onchanged, projects } = await setup();
    const made = await projects.create("  Trip ", [4, 5]);
    expect(made?.name).toBe("Trip");
    expect(names(projects)).toEqual(["Trip", "Wedding", null]);
    expect(projects.notice?.text()).toBe("“Trip” made with 2 photos.");
    expect(onchanged).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: made!.id }),
    );

    await history.undo();
    expect(names(projects)).toEqual(["Wedding", null]);
    expect(projects.notice).toBeNull();
    await history.redo();
    expect(find(projects, made!.id).photos).toBe(2);
    expect(backend.rows).toHaveLength(3);
  });

  it("makes a project without a name, of whole series", async () => {
    const { projects } = await setup();
    const made = await projects.create(" ", [2], true);
    expect(made).toMatchObject({ name: null, photos: 3 });
  });

  it("renames, and gives the old name back", async () => {
    const { history, onchanged, projects } = await setup();
    await projects.rename(find(projects, WEDDING), "Anna & Tom");
    expect(names(projects)).toEqual(["Anna & Tom", null]);
    await history.undo();
    expect(names(projects)).toEqual(["Wedding", null]);
    await history.redo();
    expect(names(projects)).toEqual(["Anna & Tom", null]);
    // Its photos are the same.
    expect(onchanged).not.toHaveBeenCalled();
  });

  it("does nothing for the same name, and clears it with a blank", async () => {
    const { backend, history, projects } = await setup();
    await projects.rename(find(projects, WEDDING), " Wedding ");
    expect(backend.calls).toEqual(["projects"]);
    expect(history.size).toBe(0);
    await projects.rename(find(projects, WEDDING), "  ");
    expect(names(projects)).toEqual([null, null]);
  });

  it("keeps a suggested project", async () => {
    const { projects } = await setup();
    await projects.keep(find(projects, LISBON));
    expect(projects.suggested).toEqual([]);
    expect(projects.mine).toHaveLength(2);
  });

  it("deletes and restores, saying that the photos stay", async () => {
    const { backend, history, onchanged, projects } = await setup();
    expect(await projects.remove(find(projects, WEDDING))).toBe(true);
    expect(names(projects)).toEqual([null]);
    expect(projects.notice?.text()).toBe(
      "“Wedding” deleted. Its photos are still in your library.",
    );
    await history.undo();
    expect(names(projects)).toEqual(["Wedding", null]);
    expect(onchanged).toHaveBeenCalledOnce();
    await history.redo();
    expect(names(projects)).toEqual([null]);
    expect(backend.photosOf(WEDDING)).toEqual([1, 9]);
  });

  it("says so when a suggestion is dismissed", async () => {
    const { projects } = await setup();
    await projects.remove(find(projects, LISBON));
    expect(projects.notice?.text()).toMatch(
      /^“Lisbon, May 3, 2026” will not be suggested again\./,
    );
  });

  it("undoes once, from the notice or from the history", async () => {
    const { backend, history, projects } = await setup();
    await projects.remove(find(projects, WEDDING));
    const { undo } = projects.notice!;
    await Promise.all([undo(), undo()]);
    expect(names(projects)).toEqual(["Wedding", null]);
    await history.undo();
    expect(backend.calls.filter((c) => c.startsWith("restore"))).toHaveLength(
      1,
    );
    await history.redo();
    expect(names(projects)).toEqual([null]);
  });

  it("adds photos, and undoes only what it added", async () => {
    const { backend, history, onchanged, projects } = await setup();
    const added = await projects.add(find(projects, WEDDING), [2, 9]);
    expect(added).toEqual([2]);
    expect(find(projects, WEDDING).photos).toBe(3);
    expect(projects.notice?.text()).toBe("1 photo added to “Wedding”.");
    expect(onchanged).toHaveBeenCalledOnce();
    await history.undo();
    expect(backend.photosOf(WEDDING)).toEqual([1, 9]);
    await history.redo();
    expect(backend.photosOf(WEDDING)).toEqual([1, 2, 9]);
    expect(onchanged).toHaveBeenCalledTimes(3);
  });

  it("records nothing when nothing was added", async () => {
    const { history, projects } = await setup();
    expect(await projects.add(find(projects, WEDDING), [9])).toEqual([]);
    expect(history.size).toBe(0);
    expect(projects.notice).toBeNull();
  });

  it("takes photos out and puts them back", async () => {
    const { backend, history, projects } = await setup();
    await projects.takeOut(find(projects, WEDDING), [1, 5]);
    expect(backend.photosOf(WEDDING)).toEqual([9]);
    expect(projects.notice?.text()).toBe(
      "1 photo taken out of “Wedding”. It is still in your library.",
    );
    await history.undo();
    expect(backend.photosOf(WEDDING)).toEqual([1, 9]);
  });

  it("toggles: adds unless the project has all, then takes out", async () => {
    const { backend, projects } = await setup();
    const wedding = find(projects, WEDDING);
    await projects.toggle(wedding, [1, 4], false);
    expect(backend.photosOf(WEDDING)).toEqual([1, 4, 9]);
    await projects.toggle(wedding, [1, 4], true);
    expect(backend.photosOf(WEDDING)).toEqual([9]);
  });

  it("completes a series the project has only in part", async () => {
    const { backend, projects } = await setup();
    const wedding = find(projects, WEDDING);
    // Photo 1 is in it, the rest of its series is not.
    await projects.toggle(wedding, [1], true, true);
    expect(backend.photosOf(WEDDING)).toEqual([1, 2, 3, 9]);
    await projects.toggle(wedding, [1], true, true);
    expect(backend.photosOf(WEDDING)).toEqual([9]);
  });

  it("says in words what failed, and records nothing", async () => {
    const { backend, history, projects } = await setup();
    backend.failNext = "disk is full";
    expect(await projects.create("Trip", [4])).toBeNull();
    expect(projects.failed).toBe("The project could not be made: disk is full");
    backend.failNext = "disk is full";
    expect(await projects.remove(find(projects, WEDDING))).toBe(false);
    expect(projects.failed).toMatch(/could not be deleted/);
    expect(history.size).toBe(0);
    expect(names(projects)).toEqual(["Wedding", null]);
    // The next change that works clears it.
    await projects.keep(find(projects, LISBON));
    expect(projects.failed).toBeNull();
  });

  it("lets the history know when undoing failed", async () => {
    const { backend, history, projects } = await setup();
    await projects.remove(find(projects, WEDDING));
    const { undo } = projects.notice!;
    backend.failNext = "disk is full";
    await expect(history.undo()).rejects.toThrow("disk is full");
    // Not undone, so it can be tried again.
    await undo();
    expect(names(projects)).toEqual(["Wedding", null]);
  });

  it("counts photos matching the filters, also after a change", async () => {
    const { projects } = await setup();
    await projects.load({ photo_ids: [9] });
    expect(projects.filtered).toBe(true);
    await projects.add(find(projects, WEDDING), [2]);
    expect(find(projects, WEDDING).photos).toBe(1);
  });

  it("keeps the newest list when an older one arrives after it", async () => {
    const answers: ((list: ProjectView[]) => void)[] = [];
    const { api } = new FakeProjects();
    const projects = new Projects({
      ...api,
      projects: () => new Promise((resolve) => answers.push(resolve)),
    });
    const first = projects.load({});
    const second = projects.load({ min_rating: 3 });
    answers[1]!([]);
    await second;
    answers[0]!([{ id: 1 } as ProjectView]);
    await first;
    expect(projects.list).toEqual([]);
  });

  it("answers only the newest question about photos", async () => {
    const answers: ((found: ProjectMembership[]) => void)[] = [];
    const { api } = new FakeProjects();
    const projects = new Projects({
      ...api,
      photoProjects: () => new Promise((resolve) => answers.push(resolve)),
    });
    const first = projects.membership([1]);
    const second = projects.membership([1]);
    answers[1]!([{ project_id: 4, photos: 1 }]);
    answers[0]!([]);
    expect(await first).toBeNull();
    expect(await second).toEqual({ 4: 1 });
  });

  it("makes changes one after the other, in order", async () => {
    const { backend, projects } = await setup();
    const wedding = find(projects, WEDDING);
    const slow = backend.api.addToProject;
    backend.api.addToProject = async (...args) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return slow(...args);
    };
    await Promise.all([
      projects.add(wedding, [4]),
      projects.takeOut(wedding, [4]),
    ]);
    expect(backend.photosOf(WEDDING)).toEqual([1, 9]);
  });
});
