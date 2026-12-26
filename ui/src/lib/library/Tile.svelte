<script lang="ts">
  import { t } from "../i18n";
  import Icon from "../components/Icon.svelte";
  import type { PhotoSummary } from "../api";
  import type { SeriesLabel } from "./series-label";
  import { isPair, pairSetting, photoUrl } from "./pair-view.svelte";
  import type { Stack } from "./stack";
  import TileBadges from "./TileBadges.svelte";

  interface Props {
    photo: PhotoSummary;
    /** Position in the timeline, for finding the tile under the pointer. */
    index?: number;
    size: number;
    selected: boolean;
    focused: boolean;
    onclick: (e: MouseEvent) => void;
    ondblclick: () => void;
    /** Adds the photo to the selection, or takes it out. */
    ontoggle?: () => void;
    /** Whether several photos are being selected (checkboxes stay visible). */
    selecting?: boolean;
    /** The photos stacked behind the tile (stacking only). */
    stack?: Stack | null;
    onstack?: () => void;
    /** Show the quality score on the tile (when sorting by it). */
    showQuality?: boolean;
    /** Where the photo sits in its series (pose, camera settings). */
    label?: SeriesLabel | null;
    /** Color slot of the photo's sub-series (`--leaf-N`). */
    leaf?: number | null;
  }

  let {
    photo,
    index,
    size,
    selected,
    focused,
    onclick,
    ondblclick,
    ontoggle,
    selecting = false,
    stack = null,
    onstack,
    showQuality = false,
    label = null,
    leaf = null,
  }: Props = $props();

  const quality = $derived(
    photo.quality === null ? null : `${Math.round(photo.quality * 100)}%`,
  );
  let failed = $state(false);
  /** The RAW of a pair could not be shown: show its JPEG instead. */
  let rawFailed = $state(false);

  function onerror() {
    if (isPair(photo) && pairSetting.view === "raw" && !rawFailed)
      rawFailed = true;
    else failed = true;
  }

  /** Picks get a green ring, the app's suggestions a light-green one. */
  const ring = $derived(
    photo.flag === "pick"
      ? "pick"
      : photo.keeper && photo.flag === "unflagged"
        ? "auto"
        : null,
  );

  const title = $derived(
    [
      photo.file_name,
      photo.captured_at?.replace("T", " "),
      photo.camera,
      photo.city,
      quality && t("tile.quality", { quality }),
    ]
      .filter(Boolean)
      .join(" · "),
  );

  const stackLabel = $derived.by(() => {
    if (!stack) return "";
    if (stack.expanded) return t("tile.stack");
    return stack.count === stack.of
      ? t("tile.unstack", { count: stack.total })
      : t("tile.unstackMatching");
  });
</script>

<!-- The timeline draws series frames behind tiles. -->
<div
  class="cell"
  style:width={`${size}px`}
  style:height={`${size}px`}
  data-index={index}
>
  <button
    class="tile"
    class:selected
    class:focused
    class:best={photo.best_in_series}
    class:rejected={photo.flag === "reject"}
    {title}
    aria-label={photo.file_name}
    aria-pressed={selected}
    data-photo-id={photo.id}
    {onclick}
    {ondblclick}
  >
    {#if failed}
      <span class="broken">{t("tile.cantShow", { file: photo.file_name })}</span
      >
    {:else}
      <img
        src={photoUrl(photo, "grid", rawFailed ? "image" : undefined)}
        alt={photo.file_name}
        loading="lazy"
        decoding="async"
        draggable="false"
        {onerror}
      />
    {/if}
    <TileBadges {photo} quality={showQuality ? quality : null} />
    {#if ring}
      <span
        class="ring {ring}"
        aria-hidden="true"
        data-ring={ring}
        data-testid="tile-ring"
      ></span>
    {/if}
    {#if photo.best_in_series}
      <span class="best-mark" title={t("tile.best")} data-testid="best-mark"
        ><Icon name="star" /> {t("tile.bestShort")}</span
      >
    {/if}
    {#if label && (label.head || label.tag)}
      <span
        class="series-label"
        style:--leaf={leaf === null ? null : `var(--leaf-${leaf})`}
        data-testid="series-label"
      >
        {#if label.head}<b data-testid="series-head">{label.head}</b>{/if}
        {#if label.tag}<span data-testid="series-tag">{label.tag}</span>{/if}
      </span>
    {/if}
    {#if photo.rating > 0}
      <span
        class="stars"
        role="img"
        aria-label={t("count.stars", { count: photo.rating })}
        >{#each { length: photo.rating }, i (i)}<Icon
            name="star"
          />{/each}</span
      >
    {/if}
  </button>
  {#if ontoggle}
    <button
      class="check"
      class:visible={selecting || selected}
      class:shifted={photo.best_in_series}
      role="checkbox"
      aria-checked={selected}
      aria-label={t("tile.select", { file: photo.file_name })}
      title={selected ? t("tile.deselectTitle") : t("tile.selectTitle")}
      onclick={() => ontoggle()}
      data-testid="tile-check"><Icon name="check" /></button
    >
  {/if}
  {#if stack}
    <button
      class="stack"
      data-testid="stack-toggle"
      aria-expanded={stack.expanded}
      title={stackLabel}
      aria-label={stackLabel}
      onclick={() => onstack?.()}
      ><Icon name="rectangle-stack" />{stack.expanded
        ? ""
        : stack.count === stack.of
          ? stack.count
          : t("tile.stackCount", {
              count: stack.count,
              total: stack.of,
            })}</button
    >
  {/if}
</div>

<style>
  .cell {
    position: relative;
    z-index: 1;
    flex-shrink: 0;
  }

  .tile {
    position: relative;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 2px solid transparent;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    overflow: hidden;
    cursor: default;
    display: flex;
    align-items: center;
    justify-content: center;
    transition:
      border-color var(--dur-fast) var(--ease-out),
      box-shadow var(--dur-fast) var(--ease-out);
  }

  .tile:hover {
    border-color: var(--muted);
  }

  .tile.selected {
    border-color: var(--info);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--info) 35%, transparent);
  }

  .tile.best {
    border-color: var(--best);
    box-shadow: 0 0 0 2px var(--best);
  }

  .tile.best.selected {
    box-shadow:
      0 0 0 2px var(--best),
      0 0 0 5px color-mix(in srgb, var(--info) 60%, transparent);
  }

  .tile.focused {
    outline: 2px solid var(--fg);
    outline-offset: 1px;
  }

  /* Inside the border, so selection and best-of-series stay visible. */
  .ring {
    position: absolute;
    inset: 0;
    border-radius: 4px;
    pointer-events: none;
  }

  .ring.pick {
    box-shadow: inset 0 0 0 3px var(--pick);
  }

  /* Quieter than a pick: often every photo of a folder is suggested. */
  .ring.auto {
    box-shadow: inset 0 0 0 2px var(--auto-pick);
  }

  .tile.rejected img {
    opacity: 0.35;
  }

  img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    user-select: none;
  }

  .broken {
    font-size: 0.75rem;
    color: var(--muted);
    padding: 0.5rem;
    overflow-wrap: anywhere;
  }

  /* The star of a series: a label in the corner that no photo hides. */
  .best-mark {
    position: absolute;
    top: 0;
    right: 0;
    display: inline-flex;
    align-items: center;
    gap: 0.25em;
    padding: 0.2rem 0.55rem 0.25rem 0.45rem;
    border-bottom-left-radius: 8px;
    background: var(--best);
    color: var(--best-fg);
    font-size: 0.78rem;
    font-weight: 750;
    --icon-size: 0.95rem;
  }

  .check {
    position: absolute;
    top: 6px;
    right: 6px;
    width: 1.3rem;
    height: 1.3rem;
    padding: 0;
    display: grid;
    place-items: center;
    border-radius: 50%;
    border: 2px solid #fff;
    background: rgb(0 0 0 / 0.35);
    color: transparent;
    --icon-size: 0.8rem;
    opacity: 0;
    box-shadow: 0 0 3px rgb(0 0 0 / 0.6);
    transition: opacity var(--dur-fast) var(--ease-out);
  }

  .check:hover:not([aria-checked="true"]) {
    background: rgb(0 0 0 / 0.55);
  }

  /* Below the label of the best photo. */
  .check.shifted {
    top: 2rem;
  }

  .cell:hover .check,
  .check.visible,
  .check:focus-visible {
    opacity: 1;
  }

  /* Blue like the border of a selected photo: green is for picks. */
  .check[aria-checked="true"] {
    background: var(--selected);
    color: #fff;
  }

  .stack {
    position: absolute;
    bottom: 6px;
    left: 6px;
    padding: 1px 6px;
    border: none;
    border-radius: 4px;
    background: rgb(0 0 0 / 0.65);
    color: #fff;
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    --icon-size: 0.85rem;
    font-size: 0.72rem;
    font-weight: 700;
  }

  .stack:hover {
    background: rgb(0 0 0 / 0.85);
  }

  /* A dark pill like the other badges keeps the stars readable on any
     photo. No CSS filters on tiles: WebKitGTK repaints every filtered
     tile on any change, which froze the app with many photos (#192). */
  .series-label {
    position: absolute;
    left: 6px;
    right: 28px;
    bottom: 6px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    font-size: 0.65rem;
    line-height: 1.3;
    color: #fff;
    text-align: left;
    pointer-events: none;
  }

  .series-label > * {
    max-width: 100%;
    padding: 0 5px;
    border-radius: 4px;
    background: rgb(0 0 0 / 0.62);
    border-left: 3px solid var(--leaf, transparent);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .stars {
    position: absolute;
    bottom: 6px;
    right: 6px;
    display: flex;
    padding: 2px 4px;
    border-radius: 4px;
    background: rgb(0 0 0 / 0.62);
    color: #ffd25e;
    --icon-size: 0.8rem;
  }
</style>
