import { describe, expect, it } from "vitest";
import { Filters } from "./filters.svelte";

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe("Filters", () => {
  it("remembers the sort order across runs, but not the filters", () => {
    const remembered = memoryStorage();
    const first = new Filters(memoryStorage(), remembered);
    first.sort = "quality_desc";
    first.autoPicked = true;
    first.save();

    // A new run: the session storage is empty, the remembered one is not.
    const next = new Filters(memoryStorage(), remembered);
    expect(next.sort).toBe("quality_desc");
    expect(next.autoPicked).toBe(false);
  });

  it("has no query and no chips by default", () => {
    const f = new Filters(memoryStorage());

    expect(f.toQuery()).toEqual({});
    expect(f.active).toBe(false);
  });

  it("filters auto-picked photos, kept for the session", () => {
    const storage = memoryStorage();
    const f = new Filters(storage);
    f.autoPicked = true;
    f.toggleFlag("pick");

    expect(f.toQuery()).toEqual({ flags: ["pick"], auto_picked: true });
    expect(f.chips.map((c) => c.label)).toContain("Auto-picked");
    f.save();
    expect(new Filters(storage).autoPicked).toBe(true);

    f.chips.find((c) => c.label === "Auto-picked")!.clear();
    expect(f.toQuery()).toEqual({ flags: ["pick"] });
    f.autoPicked = true;
    f.clear();
    expect(f.autoPicked).toBe(false);
  });

  it("builds the query from every filter", () => {
    const f = new Filters(memoryStorage());
    f.from = "2026-10-01";
    f.to = "2026-10-31";
    f.toggleFlag("pick");
    f.toggleFlag("unflagged");
    f.minRating = 3;
    f.camera = { make: "Canon", model: "Canon EOS R5" };
    f.lens = "RF50";
    f.place = { country_code: "PT", city: "Lisbon", label: "Lisbon, Portugal" };

    expect(f.toQuery()).toEqual({
      from: "2026-10-01",
      to: "2026-10-31",
      flags: ["pick", "unflagged"],
      min_rating: 3,
      camera: { make: "Canon", model: "Canon EOS R5" },
      lens: "RF50",
      country_code: "PT",
      city: "Lisbon",
    });
  });

  it("shows a chip per filter that clears it", () => {
    const f = new Filters(memoryStorage());
    f.from = "2026-10-01";
    f.toggleFlag("reject");
    f.minRating = 2;
    f.place = { country_code: "PT", label: "Portugal" };

    expect(f.chips.map((c) => c.label)).toEqual([
      "From 2026-10-01",
      "Rejects",
      "★★ or more",
      "Portugal",
    ]);
    f.chips[1]!.clear();
    expect(f.flags).toEqual([]);
    f.chips[0]!.clear();
    expect(f.toQuery()).toEqual({ min_rating: 2, country_code: "PT" });
  });

  it("toggles flags and clears everything", () => {
    const f = new Filters(memoryStorage());
    f.toggleFlag("pick");
    f.toggleFlag("pick");
    expect(f.flags).toEqual([]);
    f.toggleFlag("reject");
    f.lens = "x";
    f.clear();
    expect(f.active).toBe(false);
  });

  it("keeps filters for the session", () => {
    const storage = memoryStorage();
    const first = new Filters(storage);
    first.toggleFlag("pick");
    first.minRating = 4;
    first.save();

    const second = new Filters(storage);

    expect(second.toQuery()).toEqual({ flags: ["pick"], min_rating: 4 });
  });

  it("ignores unreadable saved filters", () => {
    const storage = memoryStorage();
    storage.setItem("picturesque.library.filters", "{not json");

    expect(new Filters(storage).active).toBe(false);
  });

  it("stacks series, expands some, and keeps stacking on clear", () => {
    const storage = memoryStorage();
    const f = new Filters(storage);
    f.stacked = true;
    f.toggleExpanded(9);
    f.toggleExpanded(3);
    f.toggleExpanded(5);
    f.toggleExpanded(5);

    expect(f.toQuery()).toEqual({
      collapse_series: true,
      expanded_series: [3, 9],
    });
    expect(f.active).toBe(false);
    f.clear();
    expect(f.stacked).toBe(true);

    f.save();
    const reopened = new Filters(storage);
    // Stacking is kept; which series were expanded is not.
    expect(reopened.toQuery()).toEqual({ collapse_series: true });
  });

  it("shows in full what became of a series shown in full, and only that", () => {
    const f = new Filters(memoryStorage());
    f.stacked = true;
    f.followExpanded([4, 7]);
    expect(f.toQuery()).toEqual({ collapse_series: true });
    f.toggleExpanded(4);
    f.followExpanded([4, 7]);
    f.followExpanded([8, 9]);
    expect(f.toQuery().expanded_series).toEqual([4, 7]);
    // Also when none of the parts has its id any more.
    f.followExpanded([5], [4]);
    expect(f.toQuery().expanded_series).toEqual([4, 5, 7]);
  });

  it("filters on scores and best photos, and sorts", () => {
    const storage = memoryStorage();
    const f = new Filters(storage);
    f.minScores = {
      sharpness: 0.5,
      exposure: 0,
      noise: 0.25,
      aesthetic: 0,
      critique: 0.7,
    };
    f.bestOnly = true;
    f.sort = "quality_desc";

    expect(f.toQuery()).toEqual({
      min_sharpness: 0.5,
      min_noise: 0.25,
      min_critique: 0.7,
      best_only: true,
      sort: "quality_desc",
    });
    expect(f.chips.map((c) => c.label)).toEqual([
      "Sharpness ≥ 50%",
      "Low noise ≥ 25%",
      "Critique score ≥ 70%",
      "Best only",
    ]);
    f.save();
    expect(new Filters(storage).toQuery()).toEqual(f.toQuery());

    f.chips[0]!.clear();
    expect(f.minScores.sharpness).toBe(0);
    f.clear();
    // Sorting is not a filter.
    expect(f.toQuery()).toEqual({ sort: "quality_desc" });
  });

  it("keeps the search as a chip, outside the query", () => {
    const f = new Filters(memoryStorage());
    f.search = "dog on a beach";
    expect(f.toQuery()).toEqual({});
    expect(f.active).toBe(true);
    expect(f.chips.map((c) => c.label)).toEqual(["“dog on a beach”"]);
    f.chips[0]!.clear();
    expect(f.search).toBe("");
  });

  it("filters on AI signals", () => {
    const storage = memoryStorage();
    const f = new Filters(storage);
    f.minScores = { ...f.minScores, aesthetic: 0.5 };
    f.hideClosedEyes = true;
    f.people = false;
    expect(f.toQuery()).toEqual({
      min_aesthetic: 0.5,
      hide_closed_eyes: true,
      people: false,
    });
    expect(f.chips.map((c) => c.label)).toEqual([
      "Aesthetic ≥ 50%",
      "No closed eyes",
      "Without people",
    ]);
    f.save();
    expect(new Filters(storage).toQuery()).toEqual(f.toQuery());
    f.clear();
    expect(f.toQuery()).toEqual({});
  });

  it("filters by person", () => {
    const storage = memoryStorage();
    const f = new Filters(storage);
    f.person = 12;
    expect(f.toQuery()).toEqual({ person: 12 });
    expect(f.chips.map((c) => c.label)).toEqual(["Person 12"]);
    f.save();
    expect(new Filters(storage).person).toBe(12);
    f.chips[0]!.clear();
    expect(f.person).toBeNull();
    f.person = 3;
    f.clear();
    expect(f.toQuery()).toEqual({});
  });

  it("filters suggested rejects, series, projects and settings", () => {
    const storage = memoryStorage();
    const f = new Filters(storage);
    f.toggleSuggested("duplicate");
    f.toggleSuggested("blurred");
    f.series = "decided";
    f.project = { id: 4, title: "Norway" };
    f.shooting = { iso: { min: 3200 }, focal_length: { min: 24, max: 70 } };
    expect(f.toQuery()).toEqual({
      suggested_rejects: ["duplicate", "blurred"],
      series: "decided",
      projects: [4],
      iso: { min: 3200 },
      focal_length: { min: 24, max: 70 },
    });
    expect(f.chips.map((c) => c.label)).toEqual([
      "Near-duplicates",
      "Blurred",
      "Decided series",
      "Project: Norway",
      "ISO 3200 or higher",
      "24 mm – 70 mm",
    ]);
    f.save();
    expect(new Filters(storage).toQuery()).toEqual(f.toQuery());

    f.chips.find((c) => c.label.startsWith("ISO"))!.clear();
    expect(f.shooting).toEqual({ focal_length: { min: 24, max: 70 } });
    f.chips[0]!.clear();
    expect(f.suggested).toEqual(["blurred"]);
    f.clear();
    expect(f.toQuery()).toEqual({});
    expect(f.active).toBe(false);
  });

  it.each([
    ["one", { min: 1, max: 1 }, "One person"],
    ["few", { min: 2, max: 3 }, "2 or 3 people"],
    ["many", { min: 4 }, "4 people or more"],
  ] as const)("filters by the number of people: %s", (people, faces, chip) => {
    const f = new Filters(memoryStorage());
    f.people = people;
    expect(f.toQuery()).toEqual({ faces });
    expect(f.chips.map((c) => c.label)).toEqual([chip]);
    f.chips[0]!.clear();
    expect(f.toQuery()).toEqual({});
  });

  it("knows which filters a decision matters to", () => {
    const decides = (set: (f: Filters) => void) => {
      const f = new Filters(memoryStorage());
      set(f);
      return f.byDecision;
    };
    expect(decides(() => {})).toBe(false);
    expect(decides((f) => (f.series = "in_series"))).toBe(false);
    expect(decides((f) => (f.people = "one"))).toBe(false);
    expect(decides((f) => f.toggleFlag("pick"))).toBe(true);
    expect(decides((f) => (f.autoPicked = true))).toBe(true);
    expect(decides((f) => f.toggleSuggested("blurred"))).toBe(true);
    expect(decides((f) => (f.minRating = 1))).toBe(true);
    expect(decides((f) => (f.series = "undecided"))).toBe(true);
    expect(decides((f) => (f.series = "decided"))).toBe(true);
  });
});
