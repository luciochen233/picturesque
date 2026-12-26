import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ProjectBar from "./ProjectBar.svelte";
import { FakeHistory, FakeProjects } from "./projects-fake";
import { Projects } from "./projects.svelte";

afterEach(cleanup);

async function setup(over = {}, props = {}) {
  const fake = new FakeProjects();
  const id = fake.has({ name: "Wedding", ...over }, [1, 2, 9]);
  const history = new FakeHistory();
  const onchanged = vi.fn();
  const projects = new Projects(fake.api, history.record, onchanged);
  await projects.load({});
  const calls = { onsections: vi.fn(), onback: vi.fn() };
  render(ProjectBar, {
    projects,
    project: projects.list![0]!,
    selectedIds: [],
    sections: false,
    ...calls,
    ...props,
  });
  return { fake, history, projects, id, onchanged, ...calls };
}

const counts = () => screen.getByTestId("project-counts");

describe("ProjectBar", () => {
  it("says what the project is, and leads back", async () => {
    const { onback } = await setup({
      first_day: "2026-05-03",
      last_day: "2026-05-03",
    });
    expect(screen.getByTestId("project-title")).toHaveTextContent("Wedding");
    expect(counts()).toHaveTextContent("May 3, 2026 · 3 photos");
    expect(screen.queryByTestId("project-keep")).toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: "Projects" }));
    expect(onback).toHaveBeenCalledOnce();
  });

  it("takes the selected photos out, and follows the project", async () => {
    const { fake, id, onchanged } = await setup({}, { selectedIds: [2, 9] });
    await fireEvent.click(screen.getByTestId("project-take-out"));
    await vi.waitFor(() => expect(counts()).toHaveTextContent("1 photo"));
    expect(fake.photosOf(id)).toEqual([1]);
    expect(onchanged).toHaveBeenCalledOnce();
    await fireEvent.click(screen.getByTestId("project-undo"));
    await vi.waitFor(() => expect(counts()).toHaveTextContent("3 photos"));
  });

  it("needs a selection to take photos out", async () => {
    await setup();
    expect(screen.getByTestId("project-take-out")).toBeDisabled();
  });

  it("renames in place", async () => {
    await setup();
    await fireEvent.click(screen.getByTestId("project-rename"));
    const field = screen.getByTestId("project-name");
    await fireEvent.input(field, { target: { value: "Anna & Tom" } });
    await fireEvent.keyDown(field, { key: "Enter" });
    await vi.waitFor(() =>
      expect(screen.getByTestId("project-title")).toHaveTextContent(
        "Anna & Tom",
      ),
    );
  });

  it("keeps a suggested project", async () => {
    await setup({ suggested: true });
    expect(screen.getByTestId("project-delete")).toHaveTextContent("Dismiss");
    await fireEvent.click(screen.getByTestId("project-keep"));
    await vi.waitFor(() =>
      expect(screen.queryByTestId("project-keep")).toBeNull(),
    );
    expect(screen.getByTestId("project-delete")).toHaveTextContent("Delete");
  });

  it("goes back once after deleting", async () => {
    const { projects, onback } = await setup();
    await fireEvent.click(screen.getByTestId("project-delete"));
    await vi.waitFor(() => expect(projects.list).toEqual([]));
    await tick();
    expect(onback).toHaveBeenCalledOnce();
  });

  it("stays when deleting fails", async () => {
    const { fake, onback } = await setup();
    fake.failNext = "disk is full";
    await fireEvent.click(screen.getByTestId("project-delete"));
    await vi.waitFor(() =>
      expect(screen.getByTestId("project-notice")).toHaveTextContent(
        /could not be deleted/,
      ),
    );
    expect(onback).not.toHaveBeenCalled();
  });

  it("goes back when the project is undone or suggested no more", async () => {
    const { fake, id, projects, onback } = await setup();
    await fake.api.deleteProject(id);
    await projects.load();
    await tick();
    expect(onback).toHaveBeenCalledOnce();
  });

  it("waits for a project that is not in the list yet", async () => {
    const project = {
      id: 77,
      name: "New",
      photos: 2,
      first_day: null,
      last_day: null,
    };
    const { onback } = await setup({}, { project });
    await tick();
    expect(screen.getByTestId("project-title")).toHaveTextContent("New");
    expect(onback).not.toHaveBeenCalled();
  });

  it("switches series in sections on and off", async () => {
    const { onsections } = await setup();
    await fireEvent.click(
      screen.getByRole("button", { name: "Series in sections" }),
    );
    expect(onsections).toHaveBeenCalledWith(true);
  });
});
