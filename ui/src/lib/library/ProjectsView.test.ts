import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PhotoQuery } from "../api";
import { FakeHistory, FakeProjects } from "./projects-fake";
import { Projects } from "./projects.svelte";
import ProjectsView from "./ProjectsView.svelte";

afterEach(cleanup);

const LISBON = {
  place: "Lisbon",
  first_day: "2026-05-03",
  last_day: "2026-05-07",
};

function backend(): FakeProjects {
  const fake = new FakeProjects();
  fake.has({ ...LISBON, suggested: true }, [7, 8]);
  fake.has({ name: "Portfolio" }, [9]);
  fake.has({ name: "Wedding", ...LISBON }, [1, 2]);
  return fake;
}

async function setup(fake = backend(), filter: PhotoQuery = {}) {
  const history = new FakeHistory();
  const projects = new Projects(fake.api, history.record);
  const onopen = vi.fn();
  render(ProjectsView, { projects, onopen });
  await projects.load(filter);
  await tick();
  return { fake, history, projects, onopen };
}

const cards = (section: "projects-mine" | "projects-suggested") =>
  within(screen.getByTestId(section)).getAllByTestId("project-card");
const titles = () =>
  screen
    .queryAllByTestId("project-open")
    .map((b) => b.textContent?.replace(/\s/g, " "));

describe("ProjectsView", () => {
  it("shows the user's projects, then the suggested ones", async () => {
    const { onopen } = await setup();
    expect(titles()).toEqual([
      "Wedding",
      "Portfolio",
      "Lisbon, May 3 – 7, 2026",
    ]);
    expect(cards("projects-mine")).toHaveLength(2);
    const [wedding] = cards("projects-mine");
    expect(wedding!.textContent?.replace(/\s+/g, " ")).toContain(
      "Lisbon · May 3 – 7, 2026 2 photos",
    );
    expect(wedding!.querySelector("img")!.src).toMatch(/grid\/1/);
    expect(screen.getByTestId("projects-suggested")).toHaveTextContent(
      /when and where your photos were taken/,
    );
    await fireEvent.click(screen.getByRole("button", { name: "Wedding" }));
    expect(onopen).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Wedding" }),
    );
  });

  it("keeps a suggestion, with the keys going along", async () => {
    await setup();
    const keep = screen.getByRole("button", { name: /^Keep Lisbon/ });
    keep.focus();
    await fireEvent.click(keep);
    await vi.waitFor(() =>
      expect(screen.queryByTestId("projects-suggested")).toBeNull(),
    );
    expect(cards("projects-mine")).toHaveLength(3);
    await vi.waitFor(() =>
      expect(document.activeElement).toHaveAttribute(
        "title",
        expect.stringMatching(/^Lisbon/),
      ),
    );
  });

  it("dismisses a suggestion and brings it back", async () => {
    await setup();
    await fireEvent.click(screen.getByTestId("project-dismiss"));
    await vi.waitFor(() =>
      expect(screen.getByTestId("project-notice")).toHaveTextContent(
        /will not be suggested again.*still in your library/,
      ),
    );
    expect(titles()).toHaveLength(2);
    await fireEvent.click(screen.getByTestId("project-undo"));
    await vi.waitFor(() => expect(titles()).toHaveLength(3));
    expect(screen.queryByTestId("project-notice")).toBeNull();
  });

  it("deletes a project; what is left keeps the keys", async () => {
    const { history } = await setup();
    const remove = screen.getByRole("button", { name: "Delete Wedding" });
    expect(remove).toHaveAttribute(
      "title",
      expect.stringMatching(/photos stay in your library/),
    );
    remove.focus();
    await fireEvent.click(remove);
    await vi.waitFor(() =>
      expect(titles()).toEqual(["Portfolio", "Lisbon, May 3 – 7, 2026"]),
    );
    await vi.waitFor(() =>
      expect(document.activeElement).toHaveTextContent("Portfolio"),
    );
    await history.undo();
    await tick();
    expect(titles()[0]).toBe("Wedding");
  });

  it("renames in place with Enter, not with Escape", async () => {
    const { fake } = await setup();
    const rename = () =>
      fireEvent.click(screen.getByRole("button", { name: "Rename Portfolio" }));
    await rename();
    let field = screen.getByTestId("project-name");
    await vi.waitFor(() => expect(document.activeElement).toBe(field));
    await fireEvent.input(field, { target: { value: "Prints" } });
    await fireEvent.keyDown(field, { key: "Escape" });
    await vi.waitFor(() =>
      expect(screen.queryByTestId("project-name")).toBeNull(),
    );
    expect(titles()).toContain("Portfolio");
    // Back on the pencil.
    expect(document.activeElement).toHaveAccessibleName("Rename Portfolio");

    await rename();
    field = screen.getByTestId("project-name");
    await fireEvent.input(field, { target: { value: "Prints" } });
    await fireEvent.keyDown(field, { key: "Enter" });
    await vi.waitFor(() => expect(titles()).toContain("Prints"));
    expect(fake.calls.filter((c) => c.startsWith("rename"))).toHaveLength(1);
  });

  it("says what a project without a name is called while naming it", async () => {
    await setup();
    await fireEvent.click(
      screen.getByRole("button", { name: /^Rename Lisbon/ }),
    );
    const field = screen.getByTestId("project-name");
    expect(field).toHaveValue("");
    expect(field).toHaveAttribute(
      "placeholder",
      expect.stringMatching(/^Lisbon, May 3/),
    );
  });

  it("says why a change failed", async () => {
    const { fake } = await setup();
    fake.failNext = "disk is full";
    await fireEvent.click(screen.getByTestId("project-keep"));
    await vi.waitFor(() =>
      expect(screen.getByTestId("project-notice")).toHaveTextContent(
        "The project could not be kept: disk is full",
      ),
    );
    expect(screen.queryByTestId("project-undo")).toBeNull();
    await fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("project-notice")).toBeNull();
  });

  it("leaves out what the filters leave empty, and says so", async () => {
    await setup(backend(), { photo_ids: [1] });
    expect(titles()).toEqual(["Wedding"]);
    expect(screen.getByTestId("projects-hidden")).toHaveTextContent(
      "2 more projects have no photos matching the filters.",
    );
    cleanup();
    await setup(backend(), { photo_ids: [99] });
    expect(screen.getByTestId("projects-no-match")).toBeInTheDocument();
  });

  it("shows an empty project of the user when nothing is filtered", async () => {
    const fake = new FakeProjects();
    fake.has({ name: "Later" });
    await setup(fake);
    expect(titles()).toEqual(["Later"]);
    expect(screen.getByTestId("project-card").querySelector("img")).toBeNull();
  });

  it("explains both ways to get projects when there are none", async () => {
    await setup(new FakeProjects());
    const empty = screen.getByTestId("projects-empty");
    expect(empty).toHaveTextContent(/choose Add to project…/);
    expect(empty).toHaveTextContent(/time and place/);
  });

  it("loads, says why it could not, and tries again", async () => {
    const fake = backend();
    fake.failNext = "disk is gone";
    const projects = new Projects(fake.api);
    render(ProjectsView, { projects, onopen: vi.fn() });
    expect(screen.getByTestId("projects-loading")).toBeInTheDocument();
    await projects.load({});
    await tick();
    expect(screen.getByRole("alert")).toHaveTextContent("disk is gone");
    await fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await vi.waitFor(() => expect(titles()).toHaveLength(3));
  });
});
