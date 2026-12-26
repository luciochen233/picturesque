import {
  addDays,
  addMonths,
  firstOf,
  lastOf,
  monthOf,
  neighbours,
  sameDayIn,
  yearOf,
  type DayIndex,
} from "./calendar-days";

/**
 * Where the calendar is: the day the keys are on, and with it the month
 * shown. It starts at the day looked at last, else at the newest one, and
 * stays between the first and the last month with photos.
 */
export class CalendarCursor {
  /** The day gone to; until then the calendar follows where it starts. */
  private chosen = $state<string | null>(null);
  /** The day asked for that has no photos, until something else is done. */
  missing = $state<string | null>(null);

  constructor(
    private readonly index: () => DayIndex,
    private readonly start: () => string | null = () => null,
  ) {}

  /** `null` as long as there are no photos to go to. */
  readonly day: string | null = $derived.by(
    () => this.chosen ?? this.start() ?? this.newest,
  );
  readonly month: string | null = $derived(this.day && monthOf(this.day));

  private get newest(): string | null {
    return this.index().days[0]?.day ?? null;
  }

  /** The nearest earlier and later months with photos. */
  readonly earlier: string | null = $derived.by(() => {
    if (this.month === null) return null;
    const { before } = neighbours(this.index().days, firstOf(this.month));
    return before && monthOf(before.day);
  });
  readonly later: string | null = $derived.by(() => {
    if (this.month === null) return null;
    const { after } = neighbours(this.index().days, lastOf(this.month));
    return after && monthOf(after.day);
  });

  /** Puts the keys on a day and shows its month. */
  go(day: string): void {
    this.missing = null;
    this.chosen = day;
  }

  /** Whether there are photos in a month or beyond it, seen from here. */
  private reaches(month: string): boolean {
    const { days } = this.index();
    if (this.month === null || month === this.month) return true;
    if (days.length === 0) return false;
    return month < this.month
      ? month >= monthOf(days.at(-1)!.day)
      : month <= monthOf(days[0]!.day);
  }

  /** Moves by days, into other months too. */
  step(days: number): void {
    if (this.day === null) return;
    const to = addDays(this.day, days);
    if (this.reaches(monthOf(to))) this.go(to);
  }

  /** Moves by months, keeping the day of the month. */
  page(months: number): void {
    if (this.day === null || this.month === null) return;
    const month = addMonths(this.month, months);
    if (this.reaches(month)) this.go(sameDayIn(month, this.day));
  }

  /** Shows a month, at its first day with photos. */
  show(month: string): void {
    this.go(this.index().byMonth.get(month)?.first ?? firstOf(month));
  }

  /** Shows a year: the month shown now if it has photos there, else the
   * nearest one that has. */
  showYear(year: string): void {
    const now = `${year}${this.month?.slice(4) ?? "-01"}`;
    const away = (month: string) =>
      Math.abs(Number(month.slice(5)) - Number(now.slice(5)));
    const months = [...this.index().byMonth.keys()]
      .filter((m) => yearOf(m) === year)
      .sort((a, b) => away(a) - away(b));
    this.show(months[0] ?? now);
  }

  latest(): void {
    if (this.newest !== null) this.go(this.newest);
  }

  /** Goes to a day asked for; `false` when it has no photos (`missing` is
   * then that day, and its month is shown). */
  goTo(day: string): boolean {
    this.go(day);
    if (this.index().byDay.has(day)) return true;
    this.missing = day;
    return false;
  }
}
