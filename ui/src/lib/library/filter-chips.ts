import { t, type MessageKey } from "../i18n";
import type { PhotoSummary, SeriesFilter, SuggestedReject } from "../api";
import type { Filters, PeopleFilter, Score } from "./filters.svelte";
import { personLabel } from "./person-names.svelte";
import { SETTINGS, rangeText } from "./shooting";

/** An active filter shown as a removable chip. */
export interface Chip {
  label: string;
  clear: () => void;
}

const FLAG_LABELS = {
  pick: "filter.flag.pick",
  unflagged: "filter.flag.unflagged",
  reject: "filter.flag.reject",
} as const satisfies Record<PhotoSummary["flag"], MessageKey>;

export const SUGGESTED_LABELS = {
  duplicate: "filter.suggested.duplicate",
  blurred: "filter.suggested.blurred",
} as const satisfies Record<SuggestedReject, MessageKey>;
export const SCORE_LABELS = {
  sharpness: "filter.score.sharpness",
  exposure: "filter.score.exposure",
  noise: "filter.score.noise",
  aesthetic: "filter.score.aesthetic",
  critique: "filter.score.critique",
} as const satisfies Record<Score, MessageKey>;

const SERIES_CHIPS = {
  in_series: "filter.chip.inSeries",
  single: "filter.chip.single",
  undecided: "filter.chip.undecided",
  decided: "filter.chip.decided",
} as const satisfies Record<SeriesFilter, MessageKey>;
const PEOPLE_CHIPS = {
  true: "filter.chip.people",
  false: "filter.chip.noPeople",
  one: "filter.chip.onePerson",
  few: "filter.chip.fewPeople",
  many: "filter.chip.manyPeople",
} as const satisfies Record<`${PeopleFilter}`, MessageKey>;
/** The active filters, in the order of the panel. */
export function chipsOf(filters: Filters): Chip[] {
  const chips: Chip[] = [];
  if (filters.from || filters.to) {
    const label =
      filters.from && filters.to
        ? t("filter.chip.range", { from: filters.from, to: filters.to })
        : filters.from
          ? t("filter.chip.from", { from: filters.from })
          : t("filter.chip.until", { to: filters.to });
    chips.push({
      label,
      clear: () => ((filters.from = ""), (filters.to = "")),
    });
  }
  for (const flag of filters.flags) {
    chips.push({
      label: t(FLAG_LABELS[flag]),
      clear: () => filters.toggleFlag(flag),
    });
  }
  if (filters.autoPicked)
    chips.push({
      label: t("filter.chip.auto"),
      clear: () => (filters.autoPicked = false),
    });
  for (const reason of filters.suggested)
    chips.push({
      label: t(SUGGESTED_LABELS[reason]),
      clear: () => filters.toggleSuggested(reason),
    });
  if (filters.minRating > 0)
    chips.push({
      label: t("filter.chip.rating", { stars: "★".repeat(filters.minRating) }),
      clear: () => (filters.minRating = 0),
    });
  if (filters.series)
    chips.push({
      label: t(SERIES_CHIPS[filters.series]),
      clear: () => (filters.series = null),
    });
  if (filters.project)
    chips.push({
      label:
        filters.project === "none"
          ? t("filter.noProject")
          : t("filter.chip.project", { title: filters.project.title }),
      clear: () => (filters.project = null),
    });
  if (filters.camera)
    chips.push({
      label: filters.cameraLabel || filters.camera.model,
      clear: () => (filters.camera = null),
    });
  if (filters.lens)
    chips.push({ label: filters.lens, clear: () => (filters.lens = null) });
  for (const setting of SETTINGS) {
    const { [setting]: range, ...others } = filters.shooting;
    if (range)
      chips.push({
        label: rangeText(setting, range),
        clear: () => (filters.shooting = others),
      });
  }
  if (filters.place)
    chips.push({
      label: filters.place.label,
      clear: () => (filters.place = null),
    });
  for (const score of Object.keys(SCORE_LABELS) as Score[]) {
    const min = filters.minScores[score];
    if (min > 0)
      chips.push({
        label: t("filter.chip.score", {
          score: t(SCORE_LABELS[score]),
          percent: Math.round(min * 100),
        }),
        clear: () => (filters.minScores = { ...filters.minScores, [score]: 0 }),
      });
  }
  if (filters.bestOnly)
    chips.push({
      label: t("filter.chip.best"),
      clear: () => (filters.bestOnly = false),
    });
  if (filters.hideClosedEyes)
    chips.push({
      label: t("filter.chip.eyes"),
      clear: () => (filters.hideClosedEyes = false),
    });
  if (filters.people !== null)
    chips.push({
      label: t(PEOPLE_CHIPS[`${filters.people}`]),
      clear: () => (filters.people = null),
    });
  if (filters.person !== null)
    chips.push({
      label: personLabel(filters.person),
      clear: () => (filters.person = null),
    });
  if (filters.search)
    chips.push({
      label: t("filter.chip.search", { search: filters.search }),
      clear: () => (filters.search = ""),
    });
  return chips;
}
