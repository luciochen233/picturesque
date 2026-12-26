<script lang="ts">
  import { t } from "../i18n";
  import type { CalendarDay } from "../api";
  import Icon from "../components/Icon.svelte";
  import { dayLabel, neighbours } from "./calendar-days";
  import type { Calendar } from "./calendar.svelte";

  /** Above the photos of a day opened from the calendar: the way back, the
   * day, and the days with photos before and after it. */
  interface Props {
    calendar: Calendar;
    day: string;
    /** Whether series are shown in sections of their own. */
    sections: boolean;
    onsections: (on: boolean) => void;
    onback: () => void;
    onopen: (day: string) => void;
  }

  let { calendar, day, sections, onsections, onback, onopen }: Props = $props();

  const here = $derived(calendar.index.byDay.get(day));
  const counts = $derived(
    [
      t("count.photos", { count: here?.photos ?? 0 }),
      here?.series && t("calendar.series", { count: here.series }),
    ]
      .filter(Boolean)
      .join(" · "),
  );
  const near = $derived(neighbours(calendar.days ?? [], day));

  const title = (what: string, to: CalendarDay | null) =>
    to === null
      ? what
      : t("calendar.otherDayTitle", {
          what,
          day: dayLabel(to.day),
          photos: t("count.photos", { count: to.photos }),
        });
</script>

<div class="bar" data-testid="day-bar">
  <button
    class="small"
    onclick={onback}
    title={t("calendar.backTitle")}
    data-testid="day-back"
    ><Icon name="calendar-days" /> {t("calendar.label")}</button
  >
  <div class="steps">
    <button
      class="step"
      disabled={near.before === null}
      title={title(t("calendar.previousDay"), near.before)}
      aria-label={title(t("calendar.previousDay"), near.before)}
      onclick={() => near.before && onopen(near.before.day)}
      data-testid="day-previous"><Icon name="chevron-left" /></button
    >
    <button
      class="step"
      disabled={near.after === null}
      title={title(t("calendar.nextDay"), near.after)}
      aria-label={title(t("calendar.nextDay"), near.after)}
      onclick={() => near.after && onopen(near.after.day)}
      data-testid="day-next"><Icon name="chevron-right" /></button
    >
  </div>
  <h2 aria-live="polite" data-testid="day-title">{dayLabel(day)}</h2>
  {#if calendar.days !== null}
    <span class="muted" data-testid="day-counts">{counts}</span>
  {/if}
  <button
    class="small sections"
    aria-pressed={sections}
    title={t("calendar.sectionsTitle")}
    onclick={() => onsections(!sections)}
    data-testid="day-sections"
    ><Icon name="queue-list" /> {t("calendar.sections")}</button
  >
</div>

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
    padding-bottom: 0.6rem;
    font-size: 0.9rem;
  }

  h2 {
    font-size: 1.05rem;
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

  .small {
    height: 2rem;
    padding: 0.2rem 0.7rem;
    font-size: 0.85rem;
    white-space: nowrap;
  }

  .sections {
    margin-left: auto;
  }
</style>
