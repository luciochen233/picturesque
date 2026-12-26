<script lang="ts">
  import { t } from "../i18n";
  import type { CalendarCursor } from "./calendar-cursor.svelte";
  import { monthLabel, yearOf, type DayIndex } from "./calendar-days";

  /** The years with photos, and the months of the one shown with how many
   * photos each has: a way to any month. */
  interface Props {
    index: DayIndex;
    cursor: CalendarCursor;
  }

  let { index, cursor }: Props = $props();

  const year = $derived(yearOf(cursor.month!));
  const months = $derived(
    Array.from({ length: 12 }, (_, i) => {
      const month = `${year}-${String(i + 1).padStart(2, "0")}`;
      return { month, photos: index.byMonth.get(month)?.photos ?? 0 };
    }),
  );
  /** A year gone to by date can be one before or after all photos. */
  const years = $derived(
    index.years.some((y) => y.year === year)
      ? index.years
      : [...index.years, { year, photos: 0 }].sort((a, b) =>
          b.year.localeCompare(a.year),
        ),
  );
</script>

<div class="year">
  <select
    value={year}
    onchange={(e) => cursor.showYear(e.currentTarget.value)}
    aria-label={t("calendar.year")}
    data-testid="calendar-year"
  >
    {#each years as y (y.year)}
      <option value={y.year}
        >{t("calendar.yearOption", {
          year: y.year,
          photos: t("count.photos", { count: y.photos }),
        })}</option
      >
    {/each}
  </select>
  <div class="months" role="group" aria-label={t("calendar.months", { year })}>
    {#each months as { month, photos } (month)}
      {@const title = t("calendar.monthTitle", {
        month: monthLabel(month),
        photos: t("count.photos", { count: photos }),
      })}
      <button
        aria-pressed={month === cursor.month}
        disabled={photos === 0}
        aria-label={title}
        {title}
        onclick={() => cursor.show(month)}
        data-testid={`calendar-month-${month}`}
        ><span>{monthLabel(month, "monthShort")}</span>
        <span class="count"
          >{photos === 0 ? "–" : t("calendar.count", { count: photos })}</span
        ></button
      >
    {/each}
  </div>
</div>

<style>
  .year {
    display: flex;
    align-items: stretch;
    gap: 0.6rem;
  }

  select {
    flex: none;
    font-size: 0.85rem;
  }

  .months {
    flex: 1;
    min-width: 0;
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    gap: 0.3rem;
  }

  .months button {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 0;
    padding: 0.25rem 0.1rem;
    font-size: 0.85rem;
    line-height: 1.3;
  }

  .count {
    color: var(--muted);
    font-size: 0.75rem;
  }

  @container calendar (max-width: 820px) {
    select {
      align-self: flex-start;
      height: 2.6rem;
    }

    .months {
      grid-template-columns: repeat(6, minmax(0, 1fr));
    }
  }

  @container calendar (max-width: 520px) {
    .year {
      flex-direction: column;
    }
  }
</style>
