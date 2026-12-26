import { describe, expect, it, vi } from "vitest";
import type { ProjectView } from "../api";
import type { ProjectChoice } from "./filters.svelte";
import { ProjectChoices } from "./project-choices.svelte";

const project = (id: number, name: string) => ({ id, name }) as ProjectView;

function setup(chosen: ProjectChoice | null, ...list: ProjectView[]) {
  const load = vi.fn(async () => list);
  const filters = { project: chosen };
  return { load, filters, choices: new ProjectChoices(load, filters) };
}

describe("ProjectChoices", () => {
  it("keeps the name of the chosen project up to date", async () => {
    const { choices, filters } = setup(
      { id: 7, title: "Trip" },
      project(8, "Party"),
      project(7, "Norway"),
    );
    await choices.load();
    expect(choices.list.map((p) => p.id)).toEqual([8, 7]);
    expect(filters.project).toEqual({ id: 7, title: "Norway" });
  });

  it("filters by a project no more when it is gone", async () => {
    const { choices, filters } = setup({ id: 7, title: "Trip" });
    await choices.load();
    expect(filters.project).toBeNull();
  });

  it("leaves other choices alone", async () => {
    const { choices, filters } = setup("none");
    await choices.load();
    expect(filters.project).toBe("none");
  });

  it("keeps what it knows when loading fails, and the newest list", async () => {
    const trip = { id: 7, title: "Trip" };
    const { choices, filters, load } = setup(trip, project(7, "Trip"));
    await choices.load();
    load.mockRejectedValueOnce(new Error("busy"));
    await choices.load();
    expect(choices.list).toHaveLength(1);
    expect(filters.project).toBe(trip);

    let late: (list: ProjectView[]) => void = () => {};
    load.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    const old = choices.load();
    await choices.load();
    late([]);
    await old;
    expect(choices.list).toHaveLength(1);
    expect(filters.project).toBe(trip);
  });
});
