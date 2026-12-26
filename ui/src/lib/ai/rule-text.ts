import type { PhotoRule, RuleCondition } from "../api";
import { t } from "../i18n";
import { rangeText, settingValue } from "../library/shooting";
import {
  FORMATS,
  type DraftCondition,
  type DraftRule,
  type Measure,
  type Problem,
  ruleProblem,
} from "./photo-rule";

/** Photo rules in words. */

/** The title of a project, `null` when there is none with this id, and
 * `undefined` while the projects are not loaded. */
export type ProjectTitle = (id: number) => string | null | undefined;

function facesText({ min, max }: { min?: number; max?: number }): string {
  const faces = (count: number) => t("count.faces", { count });
  if (max === 0) return t("critic.rule.noFaces");
  if (min !== undefined && min === max) return faces(min);
  if (min !== undefined && max !== undefined)
    return t("critic.rule.facesBetween", { from: min, to: max });
  return min === undefined
    ? t("critic.rule.orFewer", { value: faces(max ?? 0) })
    : t("critic.rule.orMore", { value: faces(min) });
}

/** A condition as part of a sentence, such as "50 mm or wider". */
export function conditionText(
  condition: RuleCondition,
  projectTitle: ProjectTitle = () => undefined,
): string {
  switch (condition.kind) {
    case "flag":
      return t(`critic.rule.${condition.flag}`);
    case "rating": {
      const stars = t("count.stars", { count: condition.min });
      return condition.min === 5
        ? stars
        : t("critic.rule.orMore", { value: stars });
    }
    case "best":
      return t("critic.rule.best");
    case "format":
      return FORMATS[condition.format];
    case "camera":
    case "lens":
      return condition.name;
    case "faces":
      return facesText(condition);
    case "setting": {
      const { setting, min, max } = condition;
      return setting === "focal_length" && min === undefined
        ? t("critic.rule.orWider", { value: settingValue(setting, max ?? 0) })
        : rangeText(setting, condition);
    }
    case "project": {
      const title = projectTitle(condition.id);
      if (title === undefined) return t("critic.rule.inProject");
      return title === null
        ? t("critic.rule.inDeletedProject")
        : t("critic.rule.inNamedProject", { title });
    }
  }
}

/** `text` at the start of a sentence; names stay as they are written. */
export function sentence(condition: RuleCondition, text: string): string {
  if (condition.kind === "camera" || condition.kind === "lens") return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The photos a rule is for, such as "Picked, or iPhone and 50 mm or
 * wider". */
export function ruleText(rule: PhotoRule, projectTitle?: ProjectTitle): string {
  const first = rule.any[0]?.all[0];
  if (!first) return t("critic.rule.everyPhoto");
  const text = rule.any
    .map((group) =>
      group.all
        .map((c) => conditionText(c, projectTitle))
        .reduce((all, next) => t("critic.rule.and", { all, next })),
    )
    .reduce((all, next) => t("critic.rule.or", { all, next }));
  return sentence(first, text);
}

/** How a value of each kind is written. */
const EXAMPLES: Record<Measure, string> = {
  iso: "800",
  shutter: "1/250",
  aperture: "2.8",
  focal_length: "50",
  faces: "2",
};

export const example = (measure: Measure): string => EXAMPLES[measure];

/** What to do about a condition that cannot be used yet. */
export function problemText(
  condition: DraftCondition,
  problem: Problem,
): string {
  if (problem === "project") return t("critic.rule.needsProject");
  if (condition.kind === "lens") return t("critic.rule.needsLens");
  if (condition.kind !== "range") return t("critic.rule.needsCamera");
  const { measure } = condition;
  if (problem === "value")
    return t("critic.rule.needsValue", { example: example(measure) });
  return measure === "shutter"
    ? t("critic.rule.unclearShutter")
    : t("critic.rule.unclear", { example: example(measure) });
}

/** What keeps a rule from being used, or `null` when nothing does. */
export function ruleProblemText(rule: DraftRule): string | null {
  const found = ruleProblem(rule);
  if (found === null) return null;
  return found === "empty"
    ? t("critic.rule.needsCondition")
    : problemText(found.condition, found.problem);
}
