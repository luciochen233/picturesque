import { i18n } from "../i18n";
import type { CalendarDay, PhotoQuery } from "../api";

/*
 * Days as the pictures have them, `YYYY-MM-DD`, and months, `YYYY-MM`.
 * They are places in a calendar and not moments in time: everything here
 * counts in UTC, so that the computer's time zone never moves a day.
 */

const DAY_MS = 86_400_000;

const time = (day: string): number => Date.parse(`${day}T00:00:00Z`);
const dayAt = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Whether `text` is a day that exists. */
export function isDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const ms = time(text);
  return !Number.isNaN(ms) && dayAt(ms) === text;
}

export const addDays = (day: string, days: number): string =>
  dayAt(time(day) + days * DAY_MS);

export const monthOf = (day: string): string => day.slice(0, 7);
export const yearOf = (day: string): string => day.slice(0, 4);

export function addMonths(month: string, months: number): string {
  const all = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1;
  const to = all + months;
  return `${String(Math.floor(to / 12)).padStart(4, "0")}-${String((to % 12) + 1).padStart(2, "0")}`;
}

export const firstOf = (month: string): string => `${month}-01`;
export const lastOf = (month: string): string =>
  addDays(firstOf(addMonths(month, 1)), -1);

/** The same day of another month, or that month's last one. */
export function sameDayIn(month: string, day: string): string {
  const last = lastOf(month);
  const same = `${month}${day.slice(7)}`;
  return same < last ? same : last;
}

/** 1 (Monday) to 7 (Sunday). */
const weekday = (day: string): number => new Date(time(day)).getUTCDay() || 7;

/** The weeks of a month, from the weekday `first` (1: Monday) on; `null`
 * where a week begins or ends in another month. */
export function weeksOf(month: string, first: number): (string | null)[][] {
  const start = firstOf(month);
  const lead = (weekday(start) - first + 7) % 7;
  const length = Number(lastOf(month).slice(8));
  const weeks: (string | null)[][] = [];
  for (let from = -lead; from < length; from += 7)
    weeks.push(
      Array.from({ length: 7 }, (_, i) =>
        from + i < 0 || from + i >= length ? null : addDays(start, from + i),
      ),
    );
  return weeks;
}

/** The place of a day in its week, from 0. */
export const weekPlace = (day: string, first: number): number =>
  (weekday(day) - first + 7) % 7;

type WeekLocale = Intl.Locale & {
  getWeekInfo?: () => { firstDay: number };
  weekInfo?: { firstDay: number };
};

/** The weekday weeks start with (1: Monday), as the interface language has
 * it where this computer is ("en-GB" rather than "en"); Monday when that is
 * not known. */
export function weekStart(
  language: string,
  system: readonly string[] = navigator.languages,
): number {
  const base = language.split("-")[0];
  const local = system.find((s) => s.split("-")[0] === base) ?? language;
  try {
    const locale: WeekLocale = new Intl.Locale(local);
    return (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 1;
  } catch {
    return 1;
  }
}

const STYLES = {
  full: { weekday: "long", day: "numeric", month: "long", year: "numeric" },
  long: { day: "numeric", month: "long", year: "numeric" },
  month: { month: "long", year: "numeric" },
  monthBrief: { month: "short", year: "numeric" },
  monthShort: { month: "short" },
  weekday: { weekday: "long" },
  weekdayShort: { weekday: "short" },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

const formats = new Map<string, Intl.DateTimeFormat>();

/** One formatter per language and style: a month asks for dozens. */
function format(style: keyof typeof STYLES): Intl.DateTimeFormat {
  const key = `${i18n.language} ${style}`;
  let known = formats.get(key);
  if (!known) {
    known = new Intl.DateTimeFormat(i18n.language, {
      ...STYLES[style],
      timeZone: "UTC",
    });
    formats.set(key, known);
  }
  return known;
}

export const dayLabel = (
  day: string,
  style: keyof typeof STYLES = "full",
): string => format(style).format(time(day));

export const monthLabel = (
  month: string,
  style: "month" | "monthBrief" | "monthShort" = "month",
): string => dayLabel(firstOf(month), style);

/** The days from `first` to `last`, such as "May 3 – 7, 2026". */
export const rangeLabel = (first: string, last: string): string =>
  first === last
    ? dayLabel(first, "long")
    : format("long").formatRange(time(first), time(last));

/** The names of the weekdays, from `first` (1: Monday) on. */
export const weekdays = (first: number): { long: string; short: string }[] =>
  Array.from({ length: 7 }, (_, i) => {
    // The first of January 2024 was a Monday.
    const day = addDays("2024-01-01", first - 1 + i);
    return {
      long: dayLabel(day, "weekday"),
      short: dayLabel(day, "weekdayShort"),
    };
  });

export interface MonthTotal {
  photos: number;
  days: number;
  /** Its first day with photos. */
  first: string;
}

/** The days with photos, by day, month and year. */
export interface DayIndex {
  /** Newest first. */
  days: readonly CalendarDay[];
  byDay: ReadonlyMap<string, CalendarDay>;
  byMonth: ReadonlyMap<string, MonthTotal>;
  /** From the last year with photos to the first, those without included. */
  years: { year: string; photos: number }[];
}

export function indexDays(days: readonly CalendarDay[]): DayIndex {
  const byMonth = new Map<string, MonthTotal>();
  const byYear = new Map<string, number>();
  for (const { day, photos } of days) {
    const month = byMonth.get(monthOf(day)) ?? { photos: 0, days: 0 };
    byMonth.set(monthOf(day), {
      photos: month.photos + photos,
      days: month.days + 1,
      first: day,
    });
    byYear.set(yearOf(day), (byYear.get(yearOf(day)) ?? 0) + photos);
  }
  const years: DayIndex["years"] = [];
  const newest = days[0];
  const oldest = days.at(-1);
  if (newest && oldest)
    for (
      let year = Number(yearOf(newest.day));
      year >= Number(yearOf(oldest.day));
      year--
    ) {
      const name = String(year).padStart(4, "0");
      years.push({ year: name, photos: byYear.get(name) ?? 0 });
    }
  return {
    days,
    byDay: new Map(days.map((d) => [d.day, d])),
    byMonth,
    years,
  };
}

/** The nearest days with photos before and after `day`. */
export function neighbours(
  days: readonly CalendarDay[],
  day: string,
): { before: CalendarDay | null; after: CalendarDay | null } {
  // Newest first: those after `day` come first.
  const from = days.findIndex((d) => d.day <= day);
  const after = from < 0 ? days.length : from;
  const earlier = days[after]?.day === day ? after + 1 : after;
  return { before: days[earlier] ?? null, after: days[after - 1] ?? null };
}

/** What a query says about order and stacking, not about which photos. */
const ARRANGING: readonly string[] = [
  "sort",
  "flat",
  "collapse_series",
  "expanded_series",
  "cursor",
  "limit",
] satisfies (keyof PhotoQuery)[];

/** Whether a query leaves photos out. */
export const narrows = (query: PhotoQuery): boolean =>
  Object.entries(query).some(
    ([key, value]) => value !== undefined && !ARRANGING.includes(key),
  );
