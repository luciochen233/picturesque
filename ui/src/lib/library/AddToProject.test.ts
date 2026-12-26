import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import AddToProject from "./AddToProject.svelte";
import { FakeHistory, FakeProjects } from "./projects-fake";
import { Projects } from "./projects.svelte";

afterEach(cleanup);

async function setup(fake: FakeProjects, photoIds: number[], props = {}) {
  const history = new FakeHistory();
  const projects = new Projects(fake.api, history.record);
  const onclose = vi.fn();
  const view = render(AddToProject, { projects, photoIds, onclose, ...props });
  await vi.waitFor(() => {
    expect(projects.list).not.toBeNull();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });
  return { fake, history, projects, onclose, ...view };
}

/** Projects 1 to 3, with all, one and none of the photos 4 and 5. */
function three(): FakeProjects {
  const fake = new FakeProjects();
  fake.has({ name: "None", suggested: true }, [9]);
  fake.has({ name: "Some" }, [4]);
  fake.has({ name: "All" }, [4, 5]);
  return fake;
}

const row = (name: string) =>
  screen.getByRole("checkbox", { name: new RegExp(name) });
const checked = (name: string) => row(name).getAttribute("aria-checked");
const status = () => screen.getByTestId("add-to-project-status");
const press = (key: string, shiftKey = false) =>
  fireEvent.keyDown(document.activeElement!, { key, shiftKey });

describe("AddToProject", () => {
  it("shows which projects have all, some or none of the photos", async () => {
    await setup(three(), [4, 5]);
    expect(
      screen.getByRole("dialog", { name: "Add to project" }),
    ).toHaveAccessibleDescription(
      "2 photos chosen. They can be in several projects.",
    );
    expect(checked("All")).toBe("true");
    expect(checked("Some")).toBe("mixed");
    expect(row("Some")).toHaveTextContent("Has 1 of 2");
    expect(checked("None")).toBe("false");
    expect(row("None")).toHaveTextContent("Suggested");
  });

  it("adds and takes out with a click, and says so", async () => {
    const { fake, history } = await setup(three(), [4, 5]);
    await fireEvent.click(row("Some"));
    await vi.waitFor(() => expect(checked("Some")).toBe("true"));
    expect(status()).toHaveTextContent("1 photo added to “Some”.");
    await fireEvent.click(row("All"));
    await vi.waitFor(() => expect(checked("All")).toBe("false"));
    expect(status()).toHaveTextContent("2 photos taken out of “All”.");
    expect(fake.photosOf(3)).toEqual([]);
    expect(history.size).toBe(2);
  });

  it("does not move a project when it is changed", async () => {
    await setup(three(), [4, 5]);
    const names = () =>
      screen.getAllByRole("checkbox").map((r) => r.dataset.project);
    const before = names();
    // It becomes the user's, who has no other project after it.
    await fireEvent.click(row("None"));
    await vi.waitFor(() => expect(checked("None")).toBe("true"));
    expect(names()).toEqual(before);
  });

  it("makes a project, named or not, and is then done", async () => {
    const { fake, projects, onclose } = await setup(three(), [4, 5]);
    await fireEvent.input(screen.getByLabelText("New project"), {
      target: { value: "Trip" },
    });
    await fireEvent.click(screen.getByTestId("add-to-project-create"));
    await vi.waitFor(() => expect(checked("Trip")).toBe("true"));
    expect(screen.getAllByRole("checkbox")[0]).toBe(row("Trip"));
    expect(status()).toHaveTextContent("“Trip” made with 2 photos.");
    expect(screen.getByLabelText("New project")).toHaveValue("");
    expect(fake.photosOf(4)).toEqual([4, 5]);
    const done = screen.getByRole("button", { name: "Done" });
    await vi.waitFor(() => expect(document.activeElement).toBe(done));
    await fireEvent.click(done);
    expect(onclose).toHaveBeenCalledOnce();
    expect(projects.notice).toBeNull();
  });

  it("says that whole series are added, and adds them", async () => {
    const fake = new FakeProjects();
    const id = fake.has({ name: "Trip" });
    await setup(fake, [2], { wholeSeries: true });
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "Whole series are added",
    );
    await fireEvent.click(row("Trip"));
    await vi.waitFor(() => expect(checked("Trip")).toBe("true"));
    expect(fake.photosOf(id)).toEqual([1, 2, 3]);
  });

  it("starts with the name when there are no projects", async () => {
    await setup(new FakeProjects(), [4]);
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText("New project")),
    );
    expect(screen.queryByRole("checkbox")).toBeNull();
    await fireEvent.submit(document.activeElement!.closest("form")!);
    await vi.waitFor(() => expect(checked("Untitled project")).toBe("true"));
  });

  it("finds a project among many", async () => {
    const fake = new FakeProjects();
    for (let i = 1; i <= 12; i++)
      fake.has({ name: `Shoot ${i}`, place: i === 7 ? "Kyoto" : "Lisbon" });
    await setup(fake, [4]);
    const search = screen.getByLabelText("Find a project");
    await vi.waitFor(() => expect(document.activeElement).toBe(search));
    await fireEvent.input(search, { target: { value: "kyo" } });
    expect(screen.getAllByRole("checkbox")).toEqual([row("Shoot 7")]);
    await press("ArrowDown");
    expect(document.activeElement).toBe(row("Shoot 7"));
    await press("ArrowUp");
    expect(document.activeElement).toBe(search);
    await fireEvent.input(search, { target: { value: "nowhere" } });
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "No project is called that.",
    );
  });

  it("keeps the focus inside, and gives it back at the end", async () => {
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const { onclose, unmount } = await setup(three(), [4, 5]);
    await vi.waitFor(() => expect(document.activeElement).toBe(row("All")));
    await press("Tab", true);
    const done = screen.getByRole("button", { name: "Done" });
    expect(document.activeElement).toBe(done);
    await press("Tab");
    expect(document.activeElement).toBe(row("All"));
    await press("Escape");
    expect(onclose).toHaveBeenCalledOnce();
    unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("says why adding failed, and can be tried again", async () => {
    const { fake } = await setup(three(), [4, 5]);
    fake.failNext = "disk is full";
    await fireEvent.click(row("Some"));
    await vi.waitFor(() =>
      expect(status()).toHaveTextContent(
        "The photos could not be added: disk is full",
      ),
    );
    await vi.waitFor(() =>
      expect(row("Some")).toHaveAttribute("aria-busy", "false"),
    );
    await fireEvent.click(row("Some"));
    await vi.waitFor(() => expect(checked("Some")).toBe("true"));
  });

  it("ignores a second click while the first is under way", async () => {
    const { fake } = await setup(three(), [4, 5]);
    await Promise.all([
      fireEvent.click(row("Some")),
      fireEvent.click(row("Some")),
    ]);
    await vi.waitFor(() => expect(checked("Some")).toBe("true"));
    await tick();
    expect(fake.calls.filter((c) => /^(add|take)/.test(c))).toEqual(["add 2"]);
  });
});
