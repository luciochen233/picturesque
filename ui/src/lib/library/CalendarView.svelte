<script lang="ts">
  import { tick, untrack } from "svelte";
  import { i18n, t } from "../i18n";
  import CalendarBar from "./CalendarBar.svelte";
  import { CalendarCursor } from "./calendar-cursor.svelte";
  import { dayLabel, neighbours, weekStart } from "./calendar-days";
  import CalendarMonth from "./CalendarMonth.svelte";
  import CalendarYear from "./CalendarYear.svelte";
  import type { Calendar } from "./calendar.svelte";

  /** The calendar: the months with their days, and a way to any day. */
  interface Props {
    calendar: Calendar;
    /** The day to start at (the one looked at last), if any. */
    at?: string | null;
    onopen: (day: string) => void;
  }

  let { calendar, at = null, onopen }: Props = $props();

  const cursor = new CalendarCursor(
    () => calendar.index,
    () => at,
  );
  const ready = $derived(calendar.days !== null && calendar.days.length > 0);
  const near = $derived(
    cursor.missing === null
      ? null
      : neighbours(calendar.days ?? [], cursor.missing),
  );

  let view = $state<HTMLElement>();

  /** Puts the keys on the cursor's day. */
  async function focusDay() {
    await tick();
    view
      ?.querySelector<HTMLElement>(`[data-day="${cursor.day}"]`)
      ?.focus({ preventScroll: false });
  }

  // Back from a day, the keys go on from it. A control in use, such as the
  // switch between the views, keeps them.
  let shown = false;
  $effect(() => {
    if (!ready || shown) return;
    shown = true;
    if (untrack(() => at) !== null && document.activeElement === document.body)
      void focusDay();
  });

  function go(day: string) {
    if (cursor.goTo(day)) onopen(day);
  }

  function onkey(move: () => void) {
    move();
    void focusDay();
  }
</script>

<div
  class="calendar"
  role="region"
  aria-label={t("calendar.label")}
  data-testid="calendar"
  bind:this={view}
>
  {#if calendar.error}
    <p class="failed error-text" role="alert" data-testid="calendar-error">
      {t("calendar.failed", { error: calendar.error })}
      <button onclick={() => void calendar.load()}>{t("calendar.retry")}</button
      >
    </p>
  {/if}
  {#if ready && cursor.month !== null && cursor.day !== null}
    <CalendarBar index={calendar.index} {cursor} ongo={go} />
    {#if cursor.missing !== null && near}
      <div class="missing" role="status" data-testid="calendar-missing">
        <span
          >{calendar.filtered
            ? t("calendar.noneMatchingOn", { day: dayLabel(cursor.missing) })
            : t("calendar.noneOn", { day: dayLabel(cursor.missing) })}</span
        >
        <span class="muted">{t("calendar.nearest")}</span>
        {#each [near.before, near.after] as day (day?.day)}
          {#if day}
            <button
              onclick={() => onopen(day.day)}
              data-testid="calendar-nearest">{dayLabel(day.day, "long")}</button
            >
          {/if}
        {/each}
      </div>
    {/if}
    <CalendarYear index={calendar.index} {cursor} />
    <CalendarMonth
      index={calendar.index}
      month={cursor.month}
      day={cursor.day}
      last={at}
      weekStart={weekStart(i18n.language)}
      {onopen}
      onday={(day) => cursor.go(day)}
      onstep={(days) => onkey(() => cursor.step(days))}
      onpage={(months) => onkey(() => cursor.page(months))}
    />
    <p class="note muted" data-testid="calendar-note">
      {t("calendar.nightNote")}
    </p>
  {:else if calendar.days !== null}
    <div class="empty" data-testid="calendar-empty">
      <h2>
        {calendar.filtered ? t("calendar.noMatch") : t("calendar.empty")}
      </h2>
      <p class="muted">
        {calendar.filtered
          ? t("calendar.noMatchHint")
          : t("calendar.emptyHint")}
      </p>
    </div>
  {:else if !calendar.error}
    <p class="muted" data-testid="calendar-loading">{t("common.loading")}</p>
  {/if}
</div>

<style>
  .calendar {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    height: 100%;
    min-height: 0;
    overflow-y: auto;
    /* Room for the ring of a focused day at the edges. */
    padding: 4px;
    container: calendar / inline-size;
  }

  .missing,
  .failed {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem 0.6rem;
    margin: 0;
    font-size: 0.9rem;
  }

  .missing {
    padding: 0.5rem 0.8rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
  }

  .missing button,
  .failed button {
    height: 1.9rem;
    padding: 0.1rem 0.7rem;
    font-size: 0.85rem;
  }

  .note {
    margin: 0;
    font-size: 0.82rem;
  }

  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
    max-width: 30rem;
    margin: 3rem auto 0;
    text-align: center;
  }

  .empty h2 {
    font-size: 1.05rem;
  }

  .empty p {
    margin: 0;
  }
</style>
