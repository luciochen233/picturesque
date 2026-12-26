<script lang="ts">
  import { t } from "../i18n";
  import { imageUrl, type CalendarDay } from "../api";
  import Icon from "../components/Icon.svelte";
  import { dayLabel } from "./calendar-days";

  /** A day in the calendar: one of its photos with the date and how many
   * there are, or only the date. */
  interface Props {
    /** `YYYY-MM-DD`. */
    day: string;
    photos: CalendarDay | undefined;
    /** Whether the keys are on this day. */
    current: boolean;
    /** Whether it is the day looked at last. */
    last: boolean;
    onopen: () => void;
  }

  let { day, photos, current, last, onopen }: Props = $props();

  /** The cover that could not be shown. */
  let failed = $state<number | null>(null);

  const date = $derived(String(Number(day.slice(8))));
  const title = $derived(
    photos
      ? t("calendar.day", {
          day: dayLabel(day),
          photos: t("count.photos", { count: photos.photos }),
        })
      : t("calendar.dayEmpty", { day: dayLabel(day) }),
  );
</script>

{#if photos}
  <div role="gridcell">
    <button
      class="day"
      class:last
      tabindex={current ? 0 : -1}
      aria-label={title}
      {title}
      onclick={onopen}
      data-day={day}
      data-testid="calendar-day"
    >
      {#if failed !== photos.cover_id}
        <img
          src={imageUrl(photos.cover_id, "grid")}
          alt=""
          loading="lazy"
          decoding="async"
          draggable="false"
          onerror={() => (failed = photos.cover_id)}
        />
      {/if}
      <span class="date">{date}</span>
      <span class="count"
        ><Icon name="photo" />{t("calendar.count", {
          count: photos.photos,
        })}</span
      >
    </button>
  </div>
{:else}
  <div
    class="day none"
    role="gridcell"
    tabindex={current ? 0 : -1}
    aria-label={title}
    data-day={day}
    data-testid="calendar-day-empty"
  >
    <span class="date">{date}</span>
  </div>
{/if}

<style>
  [role="gridcell"] {
    min-width: 0;
  }

  .day {
    position: relative;
    display: block;
    width: 100%;
    height: 100%;
    padding: 0;
    overflow: hidden;
    border: 2px solid transparent;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    font-size: 0.85rem;
  }

  button.day:hover {
    border-color: var(--muted);
  }

  .day.last {
    border-color: var(--accent);
  }

  .day.none {
    border: 1px solid color-mix(in srgb, var(--border) 55%, transparent);
    background: none;
    color: var(--muted);
  }

  .day.none .date {
    font-weight: 400;
  }

  /* Not part of the size of the week. */
  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    user-select: none;
  }

  /* On dark pills, readable on any photo, like the labels of the tiles. */
  .date,
  .count {
    position: absolute;
    padding: 0 0.4rem;
    border-radius: 4px;
    line-height: 1.45;
  }

  .date {
    top: 4px;
    left: 4px;
    font-weight: 650;
  }

  .count {
    right: 4px;
    bottom: 4px;
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.75rem;
    --icon-size: 0.8rem;
  }

  button .date,
  button .count {
    background: rgb(0 0 0 / 0.62);
    color: #fff;
  }
</style>
