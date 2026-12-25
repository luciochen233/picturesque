<script lang="ts">
  import type { PhotoSummary } from "../api";
  import { seriesSegments } from "./layout";
  import { hasLeaves, leafColor } from "./series-label";

  /** The frames behind one row of tiles: around the photos of a series
   * where it has no card of its own, and around the sub-series (a pose, a
   * view, camera settings) of a series that has several. */
  interface Props {
    photos: readonly (PhotoSummary | undefined)[];
    /** The photos of the row, [start, end). */
    start: number;
    end: number;
    tile: number;
    gap: number;
    /** Whether to frame whole series. */
    series: boolean;
  }

  let { photos, start, end, tile, gap, series }: Props = $props();

  /** How far the frame of a whole series reaches around its tiles. */
  const FRAME = 5;
  /** The same for the frame of a sub-series. */
  const LEAF = 2;

  const seriesOf = (index: number) => photos[index]?.series_id ?? null;
  const leafOf = (index: number) => {
    const photo = photos[index];
    return photo && hasLeaves(photo) ? photo.leaf_id : null;
  };
</script>

{#if series}
  {#each seriesSegments(start, end, seriesOf, tile, gap) as segment (segment.left)}
    <div
      class="series-frame"
      class:open-start={segment.openStart}
      class:open-end={segment.openEnd}
      style:left={`${segment.left - FRAME}px`}
      style:top={`${-FRAME}px`}
      style:width={`${segment.width + 2 * FRAME}px`}
      style:height={`${tile + 2 * FRAME}px`}
      data-testid="series-frame"
      data-series-id={segment.seriesId}
    ></div>
  {/each}
{/if}
{#each seriesSegments(start, end, leafOf, tile, gap) as segment (segment.left)}
  {@const photo = photos[segment.first]}
  <div
    class="leaf-frame"
    class:open-start={segment.openStart}
    class:open-end={segment.openEnd}
    style:--leaf={photo ? `var(--leaf-${leafColor(photo)})` : null}
    style:left={`${segment.left - LEAF}px`}
    style:top={`${-LEAF}px`}
    style:width={`${segment.width + 2 * LEAF}px`}
    style:height={`${tile + 2 * LEAF}px`}
    data-testid="leaf-frame"
    data-leaf-id={segment.seriesId}
  ></div>
{/each}

<style>
  .series-frame,
  .leaf-frame {
    position: absolute;
    pointer-events: none;
    border-radius: 10px;
  }

  /* The whole series: blue, with a faint wash. */
  .series-frame {
    border: 2px solid var(--series);
    background: color-mix(in srgb, var(--series) 8%, transparent);
  }

  /* A sub-series: its own hue, hugging its photos. */
  .leaf-frame {
    border: 2px solid var(--leaf);
    border-radius: 8px;
    background: color-mix(in srgb, var(--leaf) 12%, transparent);
  }

  .series-frame.open-start,
  .leaf-frame.open-start {
    border-left-style: dashed;
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
  }

  .series-frame.open-end,
  .leaf-frame.open-end {
    border-right-style: dashed;
    border-top-right-radius: 0;
    border-bottom-right-radius: 0;
  }
</style>
