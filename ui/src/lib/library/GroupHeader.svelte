<script lang="ts">
  import { t } from "../i18n";
  import type { PhotoGroup } from "../api";
  import Icon from "../components/Icon.svelte";
  import {
    groupTime,
    groupTitle,
    likelinessLevel,
    likelinessWord,
  } from "./group-label";
  import type { SeriesCut } from "./series-cut.svelte";
  import SplitButton from "./SplitButton.svelte";

  /** The header of a series' card: what it is, how surely its photos
   * belong together, and what can be done with it. */
  interface Props {
    group: PhotoGroup;
    /** Whether all of its photos in view are selected. */
    selected: boolean;
    /** Little room: the actions show only their icons. */
    narrow?: boolean;
    /** Selects its photos (a click anywhere on the header). */
    onselect: (e: MouseEvent) => void;
    oncompare: () => void;
    /** Splits the series before the current photo, when that is in it. */
    cut: SeriesCut;
    /** Opens the series' menu at a point of the window. */
    onmenu: (at: { x: number; y: number }) => void;
    /** Shows the stacked photos, or stacks them again. */
    onstack?: () => void;
    /** Whether a stacked series is shown in full. */
    expanded?: boolean;
  }

  let {
    group,
    selected,
    narrow = false,
    onselect,
    oncompare,
    cut,
    onmenu,
    onstack,
    expanded = false,
  }: Props = $props();

  const time = $derived(groupTime(group.start));
  const percent = $derived(
    group.likeliness === null ? null : Math.round(group.likeliness * 100),
  );

  const stackLabel = $derived(
    expanded ? t("group.stack") : t("group.expand", { count: group.size }),
  );

  /** Anywhere on the header but on its actions selects the series. */
  function onclick(e: MouseEvent) {
    if (!(e.target as Element).closest(".actions")) onselect(e);
  }

  function more(e: MouseEvent) {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    onmenu({ x: box.left, y: box.bottom + 4 });
  }
</script>

<div
  class="group-header"
  class:narrow
  role="presentation"
  {onclick}
  data-testid="group-header"
>
  <button
    class="title"
    aria-pressed={selected}
    title={t("group.selectTitle")}
    data-testid="group-title"
    ><Icon name={selected ? "check-circle" : "rectangle-stack"} />
    <span>{groupTitle(group)}</span></button
  >
  {#if time}
    <span class="give time muted" data-testid="group-time"
      ><span>{time}</span></span
    >
  {/if}
  {#if percent !== null && group.likeliness !== null}
    {@const word = likelinessWord(group.likeliness)}
    {@const title = t("group.likelinessTitle", { percent })}
    <span class="give bar {likelinessLevel(group.likeliness)}" {title}
      ><span
        class="meter"
        role="meter"
        aria-label={t("group.likeliness")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={t("group.likelinessValue", { percent, word })}
        ><span class="fill" style:width={`${percent}%`}></span></span
      ></span
    >
    <span class="value" {title} data-testid="group-likeliness"
      >{percent}% <b>{word}</b></span
    >
  {/if}
  {#if group.edited}
    <span
      class="edited"
      title={t("group.editedTitle")}
      data-testid="group-edited"
      ><Icon name="pencil" /><span class="give"
        ><span>{t("group.edited")}</span></span
      ></span
    >
  {/if}
  <div class="actions">
    {#if onstack}
      <button
        onclick={onstack}
        aria-expanded={expanded}
        title={expanded ? t("group.stackTitle") : t("group.expandTitle")}
        aria-label={stackLabel}
        data-testid="group-stack"
        ><Icon name="rectangle-stack" />{#if !narrow}{stackLabel}{/if}</button
      >
    {/if}
    <button
      onclick={oncompare}
      title={t("group.compareTitle")}
      aria-label={t("group.compare")}
      data-testid="group-compare"
      ><Icon name="squares-2x2" />{#if !narrow}{t("group.compare")}{/if}</button
    >
    <SplitButton
      {cut}
      seriesId={group.series_id}
      {narrow}
      testid="group-split"
    />
    <button
      onclick={more}
      title={t("group.more")}
      aria-label={t("group.more")}
      aria-haspopup="menu"
      data-testid="group-more"><Icon name="ellipsis-horizontal" /></button
    >
  </div>
</div>

<style>
  .group-header {
    --space: 0.9rem;
    display: flex;
    align-items: center;
    height: 100%;
    padding: 0 10px 0 6px;
    border-radius: 11px 11px 0 0;
    white-space: nowrap;
    user-select: none;
  }

  .group-header.narrow {
    --space: 0.55rem;
  }

  .group-header:hover {
    background: var(--hover);
  }

  .title {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.2rem 0.4rem;
    border: none;
    background: none;
    color: inherit;
    font-size: 0.98rem;
    font-weight: 650;
    --icon-size: 1.1rem;
  }

  .title :global(.icon) {
    color: var(--series);
  }

  /* Without enough room, the time goes first, then the words "Grouped by
     you", then the bar of the likeliness: each shrinks to nothing before
     the next one starts to. It is shown whole or not at all, because what
     does not fit wraps onto a line that is cut off. */
  .give {
    display: flex;
    flex-wrap: wrap;
    flex: 0 1 auto;
    min-width: 0;
    height: 1.4em;
    line-height: 1.4;
    overflow: hidden;
  }

  .give::before {
    content: "";
    height: 100%;
  }

  /* Leeway for the last fraction of a pixel. */
  .give::after {
    content: "";
    width: 2px;
  }

  .give > span {
    margin-left: var(--space);
  }

  .time {
    flex-shrink: 1000000;
    font-size: 0.85rem;
  }

  .edited {
    flex: 0 1000 auto;
    display: flex;
    align-items: center;
    /* The pencil always stays. */
    min-width: calc(var(--space) + var(--icon-size));
    padding-left: var(--space);
    overflow: hidden;
    color: var(--muted);
    font-size: 0.82rem;
    --icon-size: 0.9rem;
  }

  .edited :global(.icon) {
    flex: none;
  }

  .edited .give > span {
    margin-left: 0.35rem;
  }

  .bar {
    align-items: center;
    font-size: 0.82rem;
    --level: var(--likely-high);
  }

  .bar.likely {
    --level: var(--likely-mid);
  }

  .bar.unsure {
    --level: var(--likely-low);
  }

  .meter {
    width: 3.6rem;
    height: 0.5rem;
    overflow: hidden;
    border: 1px solid var(--group-border);
    border-radius: 999px;
    background: var(--surface);
  }

  .fill {
    display: block;
    height: 100%;
    background: var(--level);
  }

  .value {
    flex: none;
    margin-left: 0.45rem;
    font-size: 0.82rem;
  }

  .value b {
    font-weight: 650;
  }

  .actions {
    flex: none;
    display: flex;
    gap: 0.35rem;
    margin-left: auto;
    padding-left: var(--space);
    --action-height: 1.75rem;
    --action-padding: 0.1rem 0.6rem;
    --action-font: 0.82rem;
    --icon-size: 1rem;
  }

  .actions > button {
    height: var(--action-height);
    padding: var(--action-padding);
    font-size: var(--action-font);
  }

  .narrow .actions {
    gap: 0.25rem;
    --action-padding: 0.1rem 0.4rem;
  }
</style>
