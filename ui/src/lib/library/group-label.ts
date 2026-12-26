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

/** A photo's local day and time, read as UTC and to be shown as UTC: in this
 * computer's zone some hours (and days) do not exist. `null` for anything
 * else. */
function asUtc(local: string | null): number | null {
  const parts = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?/.exec(local ?? "");
  if (!parts) return null;
  const [, year, month, day, hour, minute] = parts.map(Number);
  return Date.UTC(year!, month! - 1, day, hour || 0, minute || 0);
}

/** The time of day a series starts (`start` is local, without an offset);
 * empty when unknown. */
export function groupTime(start: string | null): string {
  const at = asUtc(start);
  if (at === null) return "";
  return new Intl.DateTimeFormat(i18n.language, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(at);
}

/** The heading of a day (`YYYY-MM-DD`) in the timeline. */
export function dayHeading(day: string): string {
  const at = asUtc(day);
  if (at === null) return day;
  return new Intl.DateTimeFormat(i18n.language, {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(at);
}
