import { i18n, t, type MessageKey } from "../i18n";
import type { PhotoGroup } from "../api";

/** How surely the photos of a series belong together, in a word. */
export type Likeliness = "veryLikely" | "likely" | "unsure";

/** Lowest likeliness (0–1) of each word. */
const VERY_LIKELY = 0.8;
const LIKELY = 0.6;

const WORDS = {
  veryLikely: "group.veryLikely",
  likely: "group.likely",
  unsure: "group.unsure",
} as const satisfies Record<Likeliness, MessageKey>;

export function likelinessLevel(value: number): Likeliness {
  if (value >= VERY_LIKELY) return "veryLikely";
  return value >= LIKELY ? "likely" : "unsure";
}

export const likelinessWord = (value: number): string =>
  t(WORDS[likelinessLevel(value)]);

/** The title of a series: how many photos it has, and how many of them are
 * in view when some are filtered out or stacked. */
export function groupTitle(group: Pick<PhotoGroup, "count" | "size">): string {
  const { count, size } = group;
  return count < size
    ? t("group.titleSome", { shown: count, count: size })
    : t("group.title", { count });
}

/** The time of day a series starts (`start` is local, without an offset);
 * empty when unknown. */
export function groupTime(start: string | null): string {
  const at = start === null ? NaN : Date.parse(start);
  if (Number.isNaN(at)) return "";
  return new Intl.DateTimeFormat(i18n.language, {
    hour: "2-digit",
    minute: "2-digit",
  }).format(at);
}
