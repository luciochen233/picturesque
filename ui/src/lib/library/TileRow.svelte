<script lang="ts">
  import type { Row } from "./layout";
  import { keysOf, type Selection } from "./selection.svelte";
  import { hasLeaves, leafColor, opensLeaf, seriesLabel } from "./series-label";
  import SeriesFrames from "./SeriesFrames.svelte";
  import { stackOf } from "./stack";
  import type { LibraryStore } from "./store.svelte";
  import Tile from "./Tile.svelte";

  /** A row of photos in the timeline. */
  interface Props {
    row: Extract<Row, { kind: "tiles" }>;
    store: LibraryStore;
    selection: Selection;
    /** Whether tiles tell the series and pose they are in. */
    grouped: boolean;
    /** The edge of a tile, the space between two, and before the first. */
    tile: number;
    gap: number;
    inset: number;
    /** Whether to frame series, which have no cards in some orders. */
    frames: boolean;
    /** The photo in front of which a split would cut. */
    cut: number | null;
    stacked: boolean;
    expanded: ReadonlySet<number>;
    showQuality: boolean;
    onopen?: (index: number) => void;
    onstack?: (seriesId: number, photoId: number) => void;
  }

  let {
    row,
    store,
    selection,
    grouped,
    tile,
    gap,
    inset,
    frames,
    cut,
    stacked,
    expanded,
    showQuality,
    onopen,
    onstack,
  }: Props = $props();

  /** The width of the line where a split would cut. */
  const CUT = 4;
  /** Its place, in the middle of the gap before its photo. */
  const line = $derived(
    cut !== null && cut >= row.start && cut < row.end
      ? (cut - row.start) * (tile + gap) - (gap + CUT) / 2
      : null,
  );
</script>

<div
  class="row"
  style:top={`${row.top}px`}
  style:left={`${inset}px`}
  style:gap={`${gap}px`}
  data-card={row.card?.run.start}
>
  {#if grouped}
    <SeriesFrames
      photos={store.photos}
      start={row.start}
      end={row.end}
      {tile}
      {gap}
      series={frames}
    />
  {/if}
  {#if line !== null}
    <div
      class="cut"
      style:left={`${line}px`}
      style:width={`${CUT}px`}
      style:height={`${tile}px`}
      data-testid="cut-line"
    ></div>
  {/if}
  <!-- Keyed by photo too: a reused <img> keeps showing the previous photo
       until the new thumbnail has loaded. -->
  {#each { length: row.end - row.start } as _, k (`${row.start + k}:${store.photos[row.start + k]?.id}`)}
    {@const index = row.start + k}
    {@const photo = store.photos[index]}
    {#if photo}
      {@const leaves = grouped && hasLeaves(photo)}
      <Tile
        {photo}
        {index}
        size={tile}
        selected={selection.has(index)}
        focused={selection.focus === index}
        onclick={(e) => selection.click(index, keysOf(e))}
        ondblclick={() => onopen?.(index)}
        ontoggle={() => selection.click(index, { toggle: true })}
        selecting={selection.size > 1}
        stack={stackOf(photo, stacked, expanded)}
        {showQuality}
        label={leaves
          ? seriesLabel(photo, opensLeaf(store.photos, index))
          : null}
        leaf={leaves ? leafColor(photo) : null}
        onstack={() =>
          photo.series_id !== null && onstack?.(photo.series_id, photo.id)}
      />
    {:else}
      <div
        class="placeholder"
        style:width={`${tile}px`}
        style:height={`${tile}px`}
      ></div>
    {/if}
  {/each}
</div>

<style>
  .row {
    position: absolute;
    right: 0;
    display: flex;
  }

  /* Over the frames and beside the photos. */
  .cut {
    position: absolute;
    top: 0;
    border-radius: 2px;
    background: var(--danger);
    pointer-events: none;
  }

  .placeholder {
    border-radius: 6px;
    background: var(--surface-2);
  }
</style>
