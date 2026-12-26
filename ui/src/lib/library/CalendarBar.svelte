<script lang="ts">
  import { t } from "../i18n";
  import Icon from "../components/Icon.svelte";
  import type { CalendarCursor } from "./calendar-cursor.svelte";
  import { addMonths, isDay, monthLabel, type DayIndex } from "./calendar-days";

  /** Above the calendar: the month shown, and the ways to others. */
  interface Props {
    index: DayIndex;
    cursor: CalendarCursor;
    /** Goes to a day someone typed or picked. */
    ongo: (day: string) => void;
  }

  let { index, cursor, ongo }: Props = $props();

  let date = $state("");

  const month = $derived(cursor.month!);
  const total = $derived(index.byMonth.get(month));
  /** The nearest months with photos, where the neighbouring one has none. */
  const jumps = $derived(
    (
      [
        ["earlier", cursor.earlier, addMonths(month, -1)],
        ["later", cursor.later, addMonths(month, 1)],
      ] as const
    ).filter(([, to, neighbour]) => to !== null && to !== neighbour),
  );

  function submit(e: SubmitEvent) {
    e.preventDefault();
    if (isDay(date)) ongo(date);
  }
</script>

<div class="bar">
  <div class="steps">
    <button
      class="step"
      disabled={cursor.earlier === null}
      title={t("calendar.previousMonth")}
      aria-label={t("calendar.previousMonth")}
      onclick={() => cursor.page(-1)}
      data-testid="calendar-previous"><Icon name="chevron-left" /></button
    >
    <button
      class="step"
      disabled={cursor.later === null}
      title={t("calendar.nextMonth")}
      aria-label={t("calendar.nextMonth")}
      onclick={() => cursor.page(1)}
      data-testid="calendar-next"><Icon name="chevron-right" /></button
    >
  </div>
  <h2 id="calendar-month" aria-live="polite" data-testid="calendar-month">
    {monthLabel(month)}
  </h2>
  <span class="muted" data-testid="calendar-summary"
    >{total
      ? t("calendar.monthSummary", {
          count: total.days,
          photos: t("count.photos", { count: total.photos }),
        })
      : t("calendar.monthEmpty")}</span
  >
  {#each jumps as [side, to] (side)}
    <button
      class="small"
      title={side === "earlier"
        ? t("calendar.jumpEarlierTitle")
        : t("calendar.jumpLaterTitle")}
      onclick={() => cursor.show(to!)}
      data-testid={`calendar-jump-${side}`}
      >{#if side === "earlier"}<Icon name="chevron-left" />{/if}
      {monthLabel(to!, "monthBrief")}
      {#if side === "later"}<Icon name="chevron-right" />{/if}</button
    >
  {/each}
  <div class="far">
    <form class="date" onsubmit={submit}>
      <label for="calendar-date">{t("calendar.date")}</label>
      <input
        id="calendar-date"
        type="date"
        bind:value={date}
        data-testid="calendar-date"
      />
      <button
        class="small"
        type="submit"
        disabled={!isDay(date)}
        data-testid="calendar-go">{t("calendar.go")}</button
      >
    </form>
    <button
      class="small"
      title={t("calendar.latestTitle")}
      onclick={() => cursor.latest()}
      data-testid="calendar-latest">{t("calendar.latest")}</button
    >
  </div>
</div>

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
    font-size: 0.9rem;
  }

  .steps {
    display: flex;
    gap: 0.35rem;
  }

  .step {
    width: 2rem;
    height: 2rem;
    padding: 0;
    --icon-size: 1.2rem;
  }

  h2 {
    font-size: 1.25rem;
  }

  .small {
    height: 2rem;
    padding: 0.2rem 0.7rem;
    font-size: 0.85rem;
    white-space: nowrap;
  }

  .far,
  .date {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .far {
    gap: 0.75rem;
    margin-left: auto;
  }

  .date label {
    white-space: nowrap;
  }

  .date input {
    height: 2rem;
    padding: 0.2rem 0.5rem;
    font-size: 0.85rem;
  }
</style>
