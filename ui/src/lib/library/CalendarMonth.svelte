<script lang="ts">
  import CalendarDay from "./CalendarDay.svelte";
  import { weekdays, weekPlace, weeksOf, type DayIndex } from "./calendar-days";

  /** The days of a month in their weeks, those with photos showing one of
   * them. The arrow keys move between the days, Enter opens one. */
  interface Props {
    index: DayIndex;
    /** `YYYY-MM`. */
    month: string;
    /** The day the keys are on, in that month. */
    day: string;
    /** The day looked at last. */
    last: string | null;
    /** The weekday weeks start with, 1 (Monday) to 7. */
    weekStart: number;
    onopen: (day: string) => void;
    /** A day got the keys, by a click or the Tab key. */
    onday: (day: string) => void;
    /** Moves the keys by days. */
    onstep: (days: number) => void;
    /** Moves the keys by months. */
    onpage: (months: number) => void;
  }

  let {
    index,
    month,
    day,
    last,
    weekStart,
    onopen,
    onday,
    onstep,
    onpage,
  }: Props = $props();

  const weeks = $derived(weeksOf(month, weekStart));

  function onfocusin(e: FocusEvent) {
    const at = (e.target as HTMLElement).dataset.day;
    if (at !== undefined && at !== day) onday(at);
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const place = weekPlace(day, weekStart);
    const move: Record<string, () => void> = {
      ArrowLeft: () => onstep(-1),
      ArrowRight: () => onstep(1),
      ArrowUp: () => onstep(-7),
      ArrowDown: () => onstep(7),
      Home: () => onstep(-place),
      End: () => onstep(6 - place),
      PageUp: () => onpage(-1),
      PageDown: () => onpage(1),
    };
    if (!Object.hasOwn(move, e.key)) return;
    e.preventDefault();
    move[e.key]!();
  }
</script>

<div
  class="month"
  role="grid"
  tabindex="-1"
  aria-labelledby="calendar-month"
  aria-readonly="true"
  {onkeydown}
  {onfocusin}
  data-testid="calendar-grid"
>
  <div class="week names" role="row">
    {#each weekdays(weekStart) as name (name.long)}
      <span role="columnheader" aria-label={name.long}>{name.short}</span>
    {/each}
  </div>
  {#each weeks as week, w (`${month} ${w}`)}
    <div class="week" role="row">
      {#each week as at, i (at ?? i)}
        {#if at === null}
          <div role="gridcell"></div>
        {:else}
          <CalendarDay
            day={at}
            photos={index.byDay.get(at)}
            current={at === day}
            last={at === last}
            onopen={() => onopen(at)}
          />
        {/if}
      {/each}
    </div>
  {/each}
</div>

<style>
  .month {
    flex: 1 0 auto;
    display: flex;
    flex-direction: column;
    gap: 6px;
    outline: none;
  }

  .week {
    /* Every week as high as the others; more than the window holds
       scrolls. */
    flex: 1 0 5.2rem;
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 6px;
  }

  .week.names {
    flex: none;
    color: var(--muted);
    font-size: 0.8rem;
    text-align: center;
  }
</style>
