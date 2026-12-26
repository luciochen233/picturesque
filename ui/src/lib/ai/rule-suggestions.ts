import type { RuleCondition } from "../api";
import { t } from "../i18n";
import {
  draftOf,
  emptyProject,
  emptyRange,
  topic,
  type DraftCondition,
  type Measure,
} from "./photo-rule";
import { conditionText, sentence } from "./rule-text";

/** A condition to add with one click. */
export interface Suggestion {
  id: string;
  label: string;
  /** A new condition; one that still needs a value is empty. */
  make: () => DraftCondition;
}

/** Cameras offered by name, the most used first. */
const CAMERAS = 2;

function ready(id: string, condition: RuleCondition): Suggestion {
  return {
    id,
    label: sentence(condition, conditionText(condition)),
    make: () => draftOf(condition),
  };
}

/** What people ask for most, with the library's own cameras. */
export function commonSuggestions(cameras: readonly string[]): Suggestion[] {
  const isPhone = (name: string) => /iphone/i.test(name);
  // Every iPhone model is a camera of its own; one name covers them all.
  const phone = cameras.some(isPhone) ? ["iPhone"] : [];
  const named = cameras.filter((c) => !isPhone(c)).slice(0, CAMERAS);
  return [
    ready("picked", { kind: "flag", flag: "picked" }),
    ready("best", { kind: "best" }),
    ...[3, 4, 5].map((min) => ready(`stars-${min}`, { kind: "rating", min })),
    ...[...named, ...phone].map((name) =>
      ready(`camera-${name}`, { kind: "camera", name }),
    ),
    ready("wide", { kind: "setting", setting: "focal_length", max: 50 }),
    ready("png", { kind: "format", format: "png" }),
  ];
}

/** Everything else a rule can ask for. */
export function moreSuggestions(): Suggestion[] {
  const open = (
    id: string,
    label: string,
    make: () => DraftCondition,
  ): Suggestion => ({ id, label: t("critic.rule.open", { label }), make });
  const range = (measure: Measure, label: string) =>
    open(measure, label, () => emptyRange(measure));
  return [
    ready("auto_picked", { kind: "flag", flag: "auto_picked" }),
    ready("unflagged", { kind: "flag", flag: "unflagged" }),
    ready("jpeg", { kind: "format", format: "jpeg" }),
    ready("raw", { kind: "format", format: "raw" }),
    ready("heif", { kind: "format", format: "heif" }),
    ready("tiff", { kind: "format", format: "tiff" }),
    ready("webp", { kind: "format", format: "webp" }),
    open("camera", t("filter.camera"), () =>
      draftOf({ kind: "camera", name: "" }),
    ),
    open("lens", t("filter.lens"), () => draftOf({ kind: "lens", name: "" })),
    range("focal_length", t("filter.setting.focal_length")),
    range("iso", t("filter.setting.iso")),
    range("shutter", t("filter.setting.shutter")),
    range("aperture", t("filter.setting.aperture")),
    range("faces", t("loupe.faces")),
    open("project", t("filter.project"), emptyProject),
  ];
}

/** The suggestions that say something new about photos that already are
 * `taken`. */
export function fitting(
  suggestions: readonly Suggestion[],
  taken: readonly DraftCondition[],
): Suggestion[] {
  const topics = taken.map(topic);
  return suggestions.filter((s) => !topics.includes(topic(s.make())));
}
