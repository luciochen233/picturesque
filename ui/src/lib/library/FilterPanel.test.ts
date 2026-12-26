import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PhotoFacets, ProjectView } from "../api";
import FilterPanel from "./FilterPanel.svelte";
import { Filters } from "./filters.svelte";

vi.mock("../api", async (original) => ({
  ...(await original<typeof import("../api")>()),
  people: async () => [],
}));

afterEach(cleanup);

const project = (id: number, name: string, suggested: boolean) =>
  ({ id, name, suggested, photos: id * 10 }) as ProjectView;

function show(projects: ProjectView[] = []) {
  const filters = new Filters(null);
  const facets = {
    cameras: [],
    lenses: [],
    places: [],
    flags: [],
    auto_picked: 0,
    suggested_rejects: [{ value: "duplicate", count: 28 }],
    ratings: [0, 0, 0, 0, 0, 0],
  } as unknown as PhotoFacets;
  render(FilterPanel, { filters, facets, projects });
  return filters;
}

const click = (id: string) => fireEvent.click(screen.getByTestId(id));
const choose = (id: string, value: string | number) =>
  fireEvent.change(screen.getByTestId(id), {
    target: { value: String(value) },
  });

describe("FilterPanel", () => {
  it("filters suggested rejects by reason, with their counts", async () => {
    const filters = show();
    const duplicates = screen.getByTestId("filter-suggested-duplicate");
    expect(duplicates).toHaveTextContent("Near-duplicates 28");
    expect(screen.getByTestId("filter-suggested-blurred")).toHaveTextContent(
      "Blurred 0",
    );
    await fireEvent.click(duplicates);
    expect(duplicates).toHaveAttribute("aria-pressed", "true");
    expect(filters.toQuery()).toEqual({ suggested_rejects: ["duplicate"] });
    await fireEvent.click(duplicates);
    expect(filters.toQuery()).toEqual({});
  });

  it("filters by series and by the number of people, one choice each", async () => {
    const filters = show();
    await click("filter-series-undecided");
    await click("filter-people-few");
    expect(filters.toQuery()).toEqual({
      series: "undecided",
      faces: { min: 2, max: 3 },
    });
    await click("filter-series-single");
    await click("filter-people-true");
    expect(screen.getByTestId("filter-series-undecided")).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(filters.toQuery()).toEqual({ series: "single", people: true });
    await click("filter-series-null");
    await click("filter-people-null");
    expect(filters.toQuery()).toEqual({});
  });

  it("filters by ranges of the shooting settings", async () => {
    const filters = show();
    await choose("filter-iso-min", 400);
    await choose("filter-shutter-max", 1 / 250);
    expect(filters.toQuery()).toEqual({
      iso: { min: 400 },
      shutter: { max: 0.004 },
    });
    expect(screen.getByTestId("filter-shutter-max")).toHaveDisplayValue(
      "1/250 s",
    );
    // Nothing is between ISO 400 and a lower one.
    const highest = screen.getByTestId("filter-iso-max");
    const disabled = [...highest.querySelectorAll("option:disabled")];
    expect(disabled.map((o) => o.textContent)).toEqual(["100", "200"]);

    await choose("filter-iso-min", "");
    expect(filters.toQuery()).toEqual({ shutter: { max: 0.004 } });
    // Cleared elsewhere, the lists follow.
    filters.clear();
    await vi.waitFor(() =>
      expect(screen.getByTestId("filter-shutter-max")).toHaveDisplayValue(
        "Any",
      ),
    );
  });

  it("filters by project, the user's apart from the suggested", async () => {
    const filters = show([project(1, "Trip", true), project(2, "Baby", false)]);
    const select = screen.getByTestId("filter-project");
    expect(
      [...select.querySelectorAll("optgroup")].map((g) => [
        g.label,
        g.textContent?.trim(),
      ]),
    ).toEqual([
      ["Your projects", "Baby (20)"],
      ["Suggested", "Trip (10)"],
    ]);
    await choose("filter-project", 2);
    expect(filters.toQuery()).toEqual({ projects: [2] });
    expect(filters.chips.map((c) => c.label)).toEqual(["Project: Baby"]);
    await choose("filter-project", "none");
    expect(filters.toQuery()).toEqual({ no_project: true });
    await choose("filter-project", "");
    expect(filters.toQuery()).toEqual({});
  });

  it("offers no projects where there are none", () => {
    show();
    expect(screen.queryByTestId("filter-project")).toBeNull();
  });
});
