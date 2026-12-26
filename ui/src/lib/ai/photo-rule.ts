import type {
  FileFormat,
  PhotoRule,
  RuleCondition,
  RuleFlag,
  RuleSetting,
} from "../api";

/** Photo rules while they are edited: values as typed, which may still be
 * missing, and the way back to a `PhotoRule`. Mirrors the checks of
 * `crates/app/src/settings/rule.rs`. */

export const MAX_GROUPS = 20;
export const MAX_CONDITIONS = 20;

export const FLAGS = [
  "picked",
  "auto_picked",
  "unflagged",
] as const satisfies readonly RuleFlag[];

export const STARS = [1, 2, 3, 4, 5] as const;

/** File types with their names, the same in every language. */
export const FORMATS = {
  jpeg: "JPEG",
  raw: "RAW",
  heif: "HEIF",
  png: "PNG",
  tiff: "TIFF",
  webp: "WebP",
} as const satisfies Record<FileFormat, string>;

/** What a range measures. */
export type Measure = RuleSetting | "faces";

/** How a range is limited: up to the value, from it, from it to another
 * one, or the value itself. */
export const SPANS = ["max", "min", "between", "exactly"] as const;
export type Span = (typeof SPANS)[number];

/** One condition as edited. `id` tells rows apart on the page. */
export type DraftCondition = { id: number } & (
  | { kind: "flag"; flag: RuleFlag }
  | { kind: "rating"; min: number }
  | { kind: "best" }
  | { kind: "format"; format: FileFormat }
  | { kind: "camera" | "lens"; name: string }
  /** `to` only counts for the span `between`. */
  | { kind: "range"; measure: Measure; span: Span; value: string; to: string }
  | { kind: "project"; project: number | null }
);

/** Conditions that must all be met. */
export interface DraftGroup {
  id: number;
  all: DraftCondition[];
}

/** Any one group is enough; without groups, every photo. */
export interface DraftRule {
  any: DraftGroup[];
}

let lastId = 0;
const newId = () => ++lastId;

/** What people write around a number, such as "f/2.8" or "50 mm". */
const UNITS: Record<Measure, RegExp> = {
  iso: /^iso\s*/,
  shutter: /\s*(?:s|sec|seconds?|")$/,
  aperture: /^f\s*\/?\s*/,
  focal_length: /\s*mm$/,
  faces: /(?!)/,
};

/** Above any setting a camera has. */
const HIGHEST = 1e9;

/** The number meant by `text`, or `null` when that is not clear. Shutter
 * speeds are in seconds: "1/250", "0.5", "2 s". Cameras show 1/250 s as
 * "250", so a time that long needs its unit. */
export function parseValue(measure: Measure, text: string): number | null {
  const written = text.trim().toLowerCase();
  const bare = written.replace(UNITS[measure], "").trim();
  const whole = /^\d+$/;
  if (measure === "faces")
    return whole.test(bare) && Number(bare) < HIGHEST ? Number(bare) : null;
  const fraction = /^(\d+)\s*\/\s*(\d+)$/.exec(bare);
  if (measure === "shutter" && fraction) {
    const value = Number(fraction[1]) / Number(fraction[2]);
    return Number.isFinite(value) ? value : null;
  }
  // "12,800" and "12 800" are thousands of ISO; elsewhere "2,8" is a decimal.
  const number =
    measure === "iso" && /^\d{1,3}([ ,.]\d{3})+$/.test(bare)
      ? bare.replace(/[ ,.]/g, "")
      : bare.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(number)) return null;
  const value = Number(number);
  if (measure === "shutter" && value >= 60 && bare === written) return null;
  return value < HIGHEST ? value : null;
}

/** `value` as `parseValue` reads it back. */
export function valueText(measure: Measure, value: number): string {
  if (measure !== "shutter") return String(value);
  if (value >= 60) return `${value} s`;
  const part = Math.round(1 / value);
  return value < 1 && 1 / part === value ? `1/${part}` : String(value);
}

/** What a condition still needs, or what is wrong with it. */
export type Problem = "name" | "project" | "value" | "unclear";

export function conditionProblem(condition: DraftCondition): Problem | null {
  switch (condition.kind) {
    case "camera":
    case "lens":
      return condition.name.trim() === "" ? "name" : null;
    case "project":
      return condition.project === null ? "project" : null;
    case "range": {
      const { measure } = condition;
      const texts = usedTexts(condition);
      if (texts.some((text) => text.trim() === "")) return "value";
      return texts.some((text) => parseValue(measure, text) === null)
        ? "unclear"
        : null;
    }
    default:
      return null;
  }
}

const usedTexts = ({ span, value, to }: DraftCondition & { kind: "range" }) =>
  span === "between" ? [value, to] : [value];

/** The first thing that keeps a rule from being used; `condition` is `null`
 * for a group without conditions. */
export function ruleProblem(
  rule: DraftRule,
): { condition: DraftCondition; problem: Problem } | "empty" | null {
  for (const group of rule.any) {
    if (group.all.length === 0) return "empty";
    for (const condition of group.all) {
      const problem = conditionProblem(condition);
      if (problem) return { condition, problem };
    }
  }
  return null;
}

/** The condition as the app takes it; it must have no problem. */
export function toCondition(condition: DraftCondition): RuleCondition {
  switch (condition.kind) {
    case "flag":
      return { kind: "flag", flag: condition.flag };
    case "rating":
      return { kind: "rating", min: condition.min };
    case "best":
      return { kind: "best" };
    case "format":
      return { kind: "format", format: condition.format };
    case "camera":
    case "lens":
      return { kind: condition.kind, name: condition.name.trim() };
    case "project":
      return { kind: "project", id: condition.project ?? 0 };
    case "range": {
      const { measure, span } = condition;
      // Shutter speeds are often named the long one first: any order will do.
      const values = usedTexts(condition)
        .map((text) => parseValue(measure, text) ?? 0)
        .sort((a, b) => a - b);
      const ends = {
        ...(span === "max" ? {} : { min: values[0]! }),
        ...(span === "min" ? {} : { max: values[values.length - 1]! }),
      };
      return measure === "faces"
        ? { kind: "faces", ...ends }
        : { kind: "setting", setting: measure, ...ends };
    }
  }
}

/** The rule as the app takes it, or `null` while something is missing. */
export function toRule(rule: DraftRule): PhotoRule | null {
  if (ruleProblem(rule)) return null;
  return { any: rule.any.map((g) => ({ all: g.all.map(toCondition) })) };
}

function rangeDraft(
  measure: Measure,
  { min, max }: { min?: number; max?: number },
): DraftCondition & { kind: "range" } {
  const span: Span =
    min === undefined
      ? "max"
      : max === undefined
        ? "min"
        : min === max
          ? "exactly"
          : "between";
  const text = (value?: number) =>
    value === undefined ? "" : valueText(measure, value);
  return {
    id: newId(),
    kind: "range",
    measure,
    span,
    value: text(min ?? max),
    to: span === "between" ? text(max) : "",
  };
}

/** A range still without a value. */
export const emptyRange = (measure: Measure): DraftCondition => ({
  ...rangeDraft(measure, {}),
  span: measure === "faces" ? "min" : "max",
});

export const emptyProject = (): DraftCondition => ({
  id: newId(),
  kind: "project",
  project: null,
});

/** A condition to edit. */
export function draftOf(condition: RuleCondition): DraftCondition {
  switch (condition.kind) {
    case "project":
      return { id: newId(), kind: "project", project: condition.id };
    case "setting":
      return rangeDraft(condition.setting, condition);
    case "faces":
      return rangeDraft("faces", condition);
    default:
      return { id: newId(), ...condition };
  }
}

/** A saved rule as values to edit. */
export function toDraft(rule: PhotoRule): DraftRule {
  return {
    any: rule.any.map((g) => ({ id: newId(), all: g.all.map(draftOf) })),
  };
}

/** Whether two rules ask for the same, in the same order. */
export function sameRule(a: PhotoRule, b: PhotoRule | null): boolean {
  const text = (rule: PhotoRule) => JSON.stringify(toRule(toDraft(rule)));
  return b !== null && text(a) === text(b);
}

/** What a condition is about. Two of the same kind in one group would
 * hardly ever both be met, except a RAW file and an image of one photo. */
export function topic(condition: DraftCondition): string {
  if (condition.kind === "range") return condition.measure;
  if (condition.kind === "format")
    return condition.format === "raw" ? "raw" : "image";
  return condition.kind;
}

/** `rule` with a condition added to a group, or to a new one. */
export function withCondition(
  rule: DraftRule,
  group: number | null,
  condition: DraftCondition,
): DraftRule {
  if (group === null)
    return { any: [...rule.any, { id: newId(), all: [condition] }] };
  return {
    any: rule.any.map((g) =>
      g.id === group ? { ...g, all: [...g.all, condition] } : g,
    ),
  };
}

/** `rule` with an empty group at its end, to be filled. */
export const withGroup = (rule: DraftRule): DraftRule => ({
  any: [...rule.any, { id: newId(), all: [] }],
});

export const withoutGroup = (rule: DraftRule, group: number): DraftRule => ({
  any: rule.any.filter((g) => g.id !== group),
});

/** `rule` with the condition of the same id replaced. */
export function withChange(
  rule: DraftRule,
  condition: DraftCondition,
): DraftRule {
  return {
    any: rule.any.map((g) => ({
      ...g,
      all: g.all.map((c) => (c.id === condition.id ? condition : c)),
    })),
  };
}

/** `rule` without a condition; a group left without any goes too. */
export function withoutCondition(rule: DraftRule, id: number): DraftRule {
  return {
    any: rule.any
      .map((g) =>
        g.all.some((c) => c.id === id)
          ? { ...g, all: g.all.filter((c) => c.id !== id) }
          : g,
      )
      .filter((g, i) => g.all.length > 0 || rule.any[i]!.all.length === 0),
  };
}
