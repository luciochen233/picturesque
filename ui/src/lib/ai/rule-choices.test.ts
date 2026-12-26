import { describe, expect, it } from "vitest";
import type { ProjectView } from "../api";
import { nameMatches, RuleChoices, unknownName } from "./rule-choices.svelte";

const camera = (label: string, count: number) => ({
  value: { key: { make: "", model: label }, label },
  count,
});

describe("RuleChoices", () => {
  it("lists the most used first and names projects", async () => {
    const choices = new RuleChoices({
      photoFacets: async () => ({
        cameras: [camera("Sony", 2), camera("Nikon Z 8", 9)],
        lenses: [{ value: "50mm f/1.8", count: 1 }],
      }),
      projects: async () => [{ id: 7, name: "Lofoten" } as ProjectView],
    });
    expect(choices.projectTitle(7)).toBeUndefined();
    await choices.load();
    expect(choices.cameras).toEqual(["Nikon Z 8", "Sony"]);
    expect(choices.lenses).toEqual(["50mm f/1.8"]);
    expect(choices.projectTitle(7)).toBe("Lofoten");
    expect(choices.projectTitle(8)).toBeNull();
  });

  it("does without what cannot be loaded", async () => {
    const choices = new RuleChoices({
      photoFacets: () => Promise.reject(new Error("busy")),
      projects: async () => [],
    });
    await choices.load();
    expect(choices.cameras).toEqual([]);
    expect(choices.projects).toEqual([]);
  });
});

describe("nameMatches", () => {
  // The cases of `crates/core/src/names.rs`.
  it.each([
    ["Nikon Z 8", "z8", true],
    ["Nikon Z 8", "nikon z_8", true],
    ["Nikon Z 8", "z9", false],
    ["Apple iPhone 16 Pro", "iphone", true],
    ["Apple iPhone 16 Pro", "iphone 1", false],
    ["Apple iPhone 16 Pro", "6 pro", false],
    ["Nikon Z 50", "z5", false],
    ["Nikon Z 5_2", "z5", true],
    ["NIKKOR Z 50mm f/1.8 S", "50mm", true],
    ["NIKKOR Z 50mm f/1.8 S", "z 5", false],
    ["150mm and 50mm", "50mm", true],
    ["NIKKOR Z 24-70mm f/2.8 S", "70mm", true],
    ["Canon", "canon eos", false],
    ["Nikon Z 8", " -_ ", false],
  ])("%j has %j: %s", (name, wanted, found) => {
    expect(nameMatches(name, wanted)).toBe(found);
  });
});

describe("unknownName", () => {
  const known = ["Nikon Z 8", "Apple iPhone 15 Pro"];
  it.each([
    ["Z8", known, false],
    ["iphone15", known, false],
    ["Leica", known, true],
    ["-", known, true],
    ["", known, false],
    ["Leica", [], false],
  ])("%j in %j: %s", (name, list, unknown) => {
    expect(unknownName(name, list)).toBe(unknown);
  });
});
