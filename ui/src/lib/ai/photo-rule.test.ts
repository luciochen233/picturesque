import { describe, expect, it } from "vitest";
import type { PhotoRule, RuleCondition } from "../api";
import {
  conditionProblem,
  draftOf,
  emptyProject,
  emptyRange,
  parseValue,
  ruleProblem,
  sameRule,
  toCondition,
  toDraft,
  toRule,
  topic,
  valueText,
  withChange,
  withCondition,
  withGroup,
  withoutCondition,
  withoutGroup,
  type DraftCondition,
  type Measure,
  type Span,
} from "./photo-rule";

const range = (
  measure: Measure,
  span: Span,
  value: string,
  to = "",
): DraftCondition => ({ id: 0, kind: "range", measure, span, value, to });

describe("parseValue", () => {
  it.each<[Measure, string, number | null]>([
    ["focal_length", "50", 50],
    ["focal_length", " 50 mm ", 50],
    ["focal_length", "50MM", 50],
    ["focal_length", "6.765", 6.765],
    ["focal_length", "6,8", 6.8],
    ["focal_length", "wide", null],
    ["focal_length", "-50", null],
    ["focal_length", "24-70", null],
    ["focal_length", "1e3", null],
    ["focal_length", "", null],
    ["iso", "1600", 1600],
    ["iso", "ISO 1600", 1600],
    ["iso", "12,800", 12800],
    ["iso", "12 800", 12800],
    ["iso", "99999999999", null],
    ["aperture", "f/2.8", 2.8],
    ["aperture", "F2.8", 2.8],
    ["aperture", "2,8", 2.8],
    ["shutter", "1/250", 1 / 250],
    ["shutter", "1/250 s", 1 / 250],
    ["shutter", "1 / 60 sec", 1 / 60],
    ["shutter", "0.004", 0.004],
    ["shutter", "2", 2],
    ["shutter", '2"', 2],
    ["shutter", "120 s", 120],
    // What a camera shows for 1/250 s; four minutes would be a surprise.
    ["shutter", "250", null],
    ["shutter", "1/0", null],
    ["faces", "2", 2],
    ["faces", "0", 0],
    ["faces", "2.5", null],
    ["faces", "two", null],
  ])("%s %j is %s", (measure, text, value) => {
    expect(parseValue(measure, text)).toBe(value);
  });

  it.each<[Measure, number, string]>([
    ["shutter", 1 / 250, "1/250"],
    ["shutter", 0.004, "1/250"],
    ["shutter", 0.3, "0.3"],
    ["shutter", 1, "1"],
    ["shutter", 120, "120 s"],
    ["aperture", 2.8, "2.8"],
    ["iso", 12800, "12800"],
  ])("writes %s %s as %s, and reads it back", (measure, value, text) => {
    expect(valueText(measure, value)).toBe(text);
    expect(parseValue(measure, text)).toBe(value);
  });
});

describe("a saved rule", () => {
  const conditions: RuleCondition[] = [
    { kind: "flag", flag: "auto_picked" },
    { kind: "rating", min: 4 },
    { kind: "best" },
    { kind: "format", format: "webp" },
    { kind: "camera", name: "iPhone" },
    { kind: "lens", name: "50mm f/1.8" },
    { kind: "setting", setting: "focal_length", max: 50 },
    { kind: "setting", setting: "iso", min: 3200 },
    { kind: "setting", setting: "shutter", min: 1 / 1000, max: 1 / 60 },
    { kind: "setting", setting: "aperture", min: 8, max: 8 },
    { kind: "faces", min: 1 },
    { kind: "faces", max: 0 },
    { kind: "project", id: 7 },
  ];

  it.each(conditions)("comes back as it was: %j", (condition) => {
    expect(toCondition(draftOf(condition))).toEqual(condition);
  });

  it("comes back whole, and equals itself", () => {
    const rule: PhotoRule = {
      any: [{ all: conditions }, { all: [{ kind: "best" }] }],
    };
    expect(toRule(toDraft(rule))).toEqual(rule);
    expect(sameRule(rule, structuredClone(rule))).toBe(true);
    expect(sameRule(rule, { any: [] })).toBe(false);
    expect(sameRule(rule, null)).toBe(false);
    expect(toRule(toDraft({ any: [] }))).toEqual({ any: [] });
  });
});

describe("a range", () => {
  it.each<[Span, string, string, object]>([
    ["max", "50", "", { max: 50 }],
    ["min", "50", "", { min: 50 }],
    ["exactly", "50", "", { min: 50, max: 50 }],
    ["between", "24", "70", { min: 24, max: 70 }],
    // The other way round means the same.
    ["between", "70", "24", { min: 24, max: 70 }],
    // Left from before the span changed: does not count.
    ["max", "50", "x", { max: 50 }],
  ])("%s %s %s", (span, value, to, ends) => {
    const condition = range("focal_length", span, value, to);
    expect(conditionProblem(condition)).toBeNull();
    expect(toCondition(condition)).toEqual({
      kind: "setting",
      setting: "focal_length",
      ...ends,
    });
  });
});

describe("problems", () => {
  it.each([
    [draftOf({ kind: "camera", name: "  " }), "name"],
    [draftOf({ kind: "lens", name: "" }), "name"],
    [draftOf({ kind: "camera", name: "Z 8" }), null],
    [emptyProject(), "project"],
    [emptyRange("iso"), "value"],
    [emptyRange("faces"), "value"],
    [range("iso", "between", "100"), "value"],
    [range("iso", "between", "100", "many"), "unclear"],
    [range("shutter", "max", "250"), "unclear"],
    [draftOf({ kind: "best" }), null],
  ] as const)("%j: %s", (condition, problem) => {
    expect(conditionProblem(condition)).toBe(problem);
    const rule = { any: [{ id: 1, all: [condition] }] };
    expect(ruleProblem(rule)).toEqual(problem && { condition, problem });
    // Nothing half-done is saved.
    expect(toRule(rule) === null).toBe(problem !== null);
  });

  it("finds a group without conditions", () => {
    const rule = withGroup(toDraft({ any: [{ all: [{ kind: "best" }] }] }));
    expect(ruleProblem(rule)).toBe("empty");
    expect(toRule(rule)).toBeNull();
  });
});

describe("editing", () => {
  const picked = draftOf({ kind: "flag", flag: "picked" });
  const phone = draftOf({ kind: "camera", name: "iPhone" });
  const wide = draftOf({ kind: "setting", setting: "focal_length", max: 50 });

  it("builds “picked, or iPhone and 50 mm or wider”", () => {
    let rule = withCondition({ any: [] }, null, picked);
    rule = withGroup(rule);
    const second = rule.any[1]!.id;
    rule = withCondition(rule, second, phone);
    rule = withCondition(rule, second, wide);
    expect(toRule(rule)).toEqual({
      any: [
        { all: [{ kind: "flag", flag: "picked" }] },
        {
          all: [
            { kind: "camera", name: "iPhone" },
            { kind: "setting", setting: "focal_length", max: 50 },
          ],
        },
      ],
    });

    const renamed = withChange(rule, { ...phone, name: "Z 8" } as typeof phone);
    expect(toRule(renamed)?.any[1]?.all[0]).toEqual({
      kind: "camera",
      name: "Z 8",
    });
    // A group goes with its last condition, and only that one.
    const without = withoutCondition(withGroup(rule), picked.id);
    expect(without.any.map((g) => g.all.length)).toEqual([2, 0]);
    expect(withoutGroup(rule, second).any).toHaveLength(1);
    expect(withoutCondition(rule, wide.id).any[1]?.all).toEqual([phone]);
  });

  it("knows which conditions are about the same thing", () => {
    const format = (f: "raw" | "jpeg" | "png") =>
      topic(draftOf({ kind: "format", format: f }));
    expect(format("jpeg")).toBe(format("png"));
    // A photo can be a pair of these.
    expect(format("raw")).not.toBe(format("jpeg"));
    expect(topic(wide)).not.toBe(topic(emptyRange("iso")));
  });
});
