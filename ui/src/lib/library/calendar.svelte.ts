import { ApiError, type CalendarDay, type PhotoQuery } from "../api";
import { indexDays, narrows, type DayIndex } from "./calendar-days";

/** Backend calls the calendar needs (injectable for tests). */
export interface CalendarApi {
  calendarDays(filter?: PhotoQuery): Promise<CalendarDay[]>;
}

/** The days with photos. */
export class Calendar {
  /** Newest first; `null` until loaded. */
  days = $state.raw<CalendarDay[] | null>(null);
  error = $state<string | null>(null);
  /** Whether filters leave photos out of `days`. */
  filtered = $state(false);
  /** The days by day, month and year. */
  readonly index: DayIndex = $derived(indexDays(this.days ?? []));
  private filter: PhotoQuery = {};
  private generation = 0;

  constructor(private readonly api: CalendarApi) {}

  /** Loads the days with photos matching `filter` (by default those of the
   * last time). */
  async load(filter: PhotoQuery = this.filter): Promise<void> {
    this.filter = filter;
    const generation = ++this.generation;
    try {
      const days = await this.api.calendarDays(filter);
      if (generation !== this.generation) return;
      this.days = days;
      this.filtered = narrows(filter);
      this.error = null;
    } catch (e) {
      if (generation === this.generation) this.error = ApiError.from(e).message;
    }
  }
}
