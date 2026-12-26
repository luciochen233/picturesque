import { describe, expect, it } from "vitest";
import { conditionProblem, draftOf, toCondition } from "./photo-rule";
import {
  commonSuggestions,
  fitting,
  moreSuggestions,
} from "./rule-suggestions";

const labels = (list: { label: string }[]) => list.map((s) => s.label);

describe("suggestions", () => {
  it("offers the usual choices and the library's own cameras", () => {
    const cameras = [
      "Nikon Z 8",
      "Apple iPhone 15 Pro",
      "Apple iPhone 12",
      "Sony ILCE-7M4",
      "Canon EOS R5",
    ];
    expect(labels(commonSuggestions(cameras))).toEqual([
      "Picked",
      "Best of its series",
      "3 stars or more",
      "4 stars or more",
      "5 stars",
      "Nikon Z 8",
      "Sony ILCE-7M4",
      // One for every model.
      "iPhone",
      "50 mm or wider",
      "PNG",
    ]);
    expect(labels(commonSuggestions([]))).not.toContain("iPhone");
  });

  it("makes finished conditions, or empty ones where a value is needed", () => {
    for (const s of commonSuggestions(["Nikon Z 8"]))
      expect(conditionProblem(s.make()), s.id).toBeNull();
    for (const s of moreSuggestions())
      expect(conditionProblem(s.make()) !== null, s.id).toBe(
        s.label.endsWith("…"),
      );
    const wide = commonSuggestions([]).find((s) => s.id === "wide")!;
    expect(toCondition(wide.make())).toEqual({
      kind: "setting",
      setting: "focal_length",
      max: 50,
    });
  });

  it("leaves out what a group already asks for", () => {
    const taken = [
      draftOf({ kind: "rating", min: 4 }),
      draftOf({ kind: "format", format: "jpeg" }),
      draftOf({ kind: "setting", setting: "iso", min: 800 }),
    ];
    const left = fitting(
      [...commonSuggestions([]), ...moreSuggestions()],
      taken,
    );
    const ids = left.map((s) => s.id);
    expect(ids).toContain("picked");
    expect(ids).toContain("raw");
    expect(ids).toContain("shutter");
    for (const id of ["stars-3", "png", "tiff", "iso"])
      expect(ids).not.toContain(id);
  });
});
