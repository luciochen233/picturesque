import { describe, expect, it } from "vitest";
import type { PhotoRule, RuleCondition } from "../api";
import { draftOf, emptyProject, emptyRange, toDraft } from "./photo-rule";
import { conditionText, ruleProblemText, ruleText } from "./rule-text";

const PICKED: RuleCondition = { kind: "flag", flag: "picked" };
const PHONE: RuleCondition = { kind: "camera", name: "iPhone" };
const WIDE: RuleCondition = {
  kind: "setting",
  setting: "focal_length",
  max: 50,
};

describe("conditionText", () => {
  it.each<[RuleCondition, string]>([
    [PICKED, "picked"],
    [{ kind: "flag", flag: "auto_picked" }, "picked by the app"],
    [{ kind: "flag", flag: "unflagged" }, "not picked or rejected yet"],
    [{ kind: "rating", min: 1 }, "1 star or more"],
    [{ kind: "rating", min: 3 }, "3 stars or more"],
    [{ kind: "rating", min: 5 }, "5 stars"],
    [{ kind: "best" }, "best of its series"],
    [{ kind: "format", format: "png" }, "PNG"],
    [{ kind: "format", format: "webp" }, "WebP"],
    [PHONE, "iPhone"],
    [WIDE, "50 mm or wider"],
    [
      { kind: "setting", setting: "focal_length", min: 200 },
      "200 mm or longer",
    ],
    [
      { kind: "setting", setting: "focal_length", min: 24, max: 70 },
      "24 mm – 70 mm",
    ],
    [{ kind: "setting", setting: "iso", min: 3200 }, "ISO 3200 or higher"],
    [
      { kind: "setting", setting: "shutter", max: 1 / 250 },
      "1/250 s or faster",
    ],
    [{ kind: "setting", setting: "aperture", max: 2.8 }, "f/2.8 or wider"],
    [{ kind: "faces", min: 1 }, "1 face or more"],
    [{ kind: "faces", max: 0 }, "no faces"],
    [{ kind: "faces", max: 2 }, "2 faces or fewer"],
    [{ kind: "faces", min: 2, max: 2 }, "2 faces"],
    [{ kind: "faces", min: 2, max: 4 }, "2 to 4 faces"],
    [{ kind: "project", id: 7 }, "in “Lofoten”"],
    [{ kind: "project", id: 8 }, "in a deleted project"],
  ])("%j is “%s”", (condition, text) => {
    const title = (id: number) => (id === 7 ? "Lofoten" : null);
    expect(conditionText(condition, title)).toBe(text);
  });

  it("does not call a project deleted while the projects load", () => {
    expect(conditionText({ kind: "project", id: 7 })).toBe("in a project");
  });
});

describe("ruleText", () => {
  it.each<[PhotoRule, string]>([
    [{ any: [] }, "All photos"],
    [{ any: [{ all: [PICKED] }] }, "Picked"],
    [
      { any: [{ all: [PICKED] }, { all: [PHONE, WIDE] }] },
      "Picked, or iPhone and 50 mm or wider",
    ],
    // A name keeps its first letter.
    [{ any: [{ all: [PHONE, PICKED] }] }, "iPhone and picked"],
  ])("%j is “%s”", (rule, text) => {
    expect(ruleText(rule)).toBe(text);
  });
});

describe("ruleProblemText", () => {
  it.each([
    [draftOf({ kind: "camera", name: "" }), "Choose a camera"],
    [draftOf({ kind: "lens", name: "" }), "Choose a lens"],
    [emptyProject(), "Choose a project."],
    [emptyRange("focal_length"), "Enter a value, for example 50."],
    [
      { ...emptyRange("aperture"), value: "wide" },
      "Write a number, for example 2.8.",
    ],
    [{ ...emptyRange("shutter"), value: "250" }, "Write 1/250 for a fraction"],
  ])("%j: %s", (condition, text) => {
    const rule = { any: [{ id: 1, all: [condition] }] };
    expect(ruleProblemText(rule)).toContain(text);
  });

  it("is silent about a finished rule, not about an empty group", () => {
    expect(ruleProblemText(toDraft({ any: [{ all: [WIDE] }] }))).toBeNull();
    expect(ruleProblemText({ any: [{ id: 1, all: [] }] })).toBe(
      "Choose what these photos must be.",
    );
  });
});
