<script lang="ts">
  import { untrack } from "svelte";
  import { t } from "../i18n";
  import Icon from "../components/Icon.svelte";
  import { imageUrl } from "../api";
  import { stripRange, stripScroll } from "./compare-geometry";
  import type { ComparePhotos } from "./compare-photos.svelte";
  import type { CompareState } from "./compare-state.svelte";

  /** Every photo being compared, with arrows to the next candidate. */
  interface Props {
    photos: ComparePhotos;
    compare: CompareState;
    onselect: (id: number) => void;
    onstep: (delta: 1 | -1) => void;
  }

  let { photos, compare, onselect, onstep }: Props = $props();

  /** From one frame to the next, in pixels (see `.item`). */
  const PITCH = 90;

  const ids = $derived(compare.ids);
  let strip = $state<HTMLElement>();
  let width = $state(0);
  let scroll = $state(0);
  // Only the frames around the visible ones are in the page.
  const range = $derived(
    stripRange(scroll, width || window.innerWidth, PITCH, ids.length),
  );

  // Follows the candidate, also while flipping through.
  $effect(() => {
    const at = compare.candidateId;
    if (at === undefined || !strip || width === 0) return;
    const to = stripScroll(
      ids.indexOf(at),
      untrack(() => scroll),
      width,
      PITCH,
      ids.length,
    );
    strip.scrollLeft = to;
    scroll = to;
  });
</script>

<div class="row">
  <button
    type="button"
    class="arrow"
    onclick={() => onstep(-1)}
    disabled={compare.index <= 0}
    title={t("compare.previousCandidate")}
    aria-label={t("compare.previousCandidate")}
    data-testid="compare-previous"><Icon name="chevron-left" /></button
  >
  <nav
    class="strip"
    aria-label={t("compare.strip")}
    bind:this={strip}
    bind:clientWidth={width}
    onscroll={(e) => (scroll = e.currentTarget.scrollLeft)}
    data-testid="compare-strip"
  >
    <div class="track" style:width={`${ids.length * PITCH}px`}>
      {#each ids.slice(range.start, range.end) as id, k (id)}
        {@const index = range.start + k}
        {@const photo = photos.byId[id]}
        {@const role =
          id === compare.pickId
            ? "pick"
            : id === compare.candidateId
              ? "candidate"
              : null}
        <button
          type="button"
          class="item"
          class:pick={role === "pick"}
          class:candidate={role === "candidate"}
          class:rejected={photo?.flag === "reject"}
          style:left={`${index * PITCH}px`}
          tabindex={role === "candidate" ? 0 : -1}
          aria-current={role === "candidate"}
          title={photo?.file_name}
          onclick={() => onselect(id)}
          data-testid="compare-strip-photo"
          data-photo-id={id}
          data-role={role}
        >
          <span class="thumb">
            <img
              src={imageUrl(id, "grid")}
              alt={photo?.file_name ?? ""}
              decoding="async"
              draggable="false"
            />
            {#if photo?.best_in_series}<span class="mark best"
                ><Icon name="star" label={t("compare.best")} /></span
              >{/if}
            {#if photo?.flag === "pick"}<span class="mark flag picked"
                ><Icon name="check" label={t("compare.pick")} /></span
              >{:else if photo?.flag === "reject"}<span
                class="mark flag refused"
                ><Icon name="x-mark" label={t("compare.rejected")} /></span
              >{/if}
            {#if photo && photo.rating > 0}<span
                class="mark rating"
                role="img"
                aria-label={t("count.stars", { count: photo.rating })}
                >{photo.rating}<Icon name="star" /></span
              >{/if}
          </span>
          <span class="label"
            >{role === "pick"
              ? t("compare.yourPick")
              : role === "candidate"
                ? t("compare.candidate")
                : index + 1}</span
          >
        </button>
      {/each}
    </div>
  </nav>
  <button
    type="button"
    class="arrow"
    onclick={() => onstep(1)}
    disabled={compare.index >= compare.candidates.length - 1}
    title={t("compare.nextCandidate")}
    aria-label={t("compare.nextCandidate")}
    data-testid="compare-next"><Icon name="chevron-right" /></button
  >
</div>

<style>
  .row {
    flex-shrink: 0;
    display: flex;
    align-items: stretch;
    gap: 0.4rem;
    height: 5.4rem;
  }

  .arrow {
    flex-shrink: 0;
    width: 3rem;
    padding: 0;
    background: #262624;
    border-color: #3a3a36;
    color: inherit;
    --icon-size: 1.8rem;
  }

  .arrow:hover:not(:disabled) {
    background: #3a3a36;
  }

  .strip {
    flex: 1;
    min-width: 0;
    overflow-x: auto;
    overflow-y: hidden;
    overscroll-behavior: contain;
  }

  .track {
    position: relative;
    height: 100%;
    margin: 0 auto;
  }

  .item {
    position: absolute;
    top: 0;
    width: 86px;
    margin: 0 2px;
    padding: 0;
    display: flex;
    flex-direction: column;
    border: none;
    border-radius: 5px;
    background: transparent;
    color: #9a9a94;
    transition: none;
  }

  .item:focus-visible {
    outline-offset: -2px;
  }

  .thumb {
    position: relative;
    display: block;
    height: 54px;
    border: 3px solid transparent;
    border-radius: 5px;
    background: #0d0d0c;
    overflow: hidden;
  }

  .item:hover .thumb {
    border-color: #6b6b66;
  }

  .pick .thumb {
    border-color: var(--accent);
  }

  .candidate .thumb {
    border-color: #ececea;
  }

  .thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .rejected img {
    opacity: 0.35;
  }

  .label {
    align-self: center;
    margin-top: 2px;
    padding: 0 5px;
    border-radius: 3px;
    font-size: 0.68rem;
    line-height: 1rem;
    white-space: nowrap;
  }

  .pick .label {
    background: var(--accent);
    color: var(--accent-fg);
    font-weight: 700;
  }

  .candidate .label {
    background: #ececea;
    color: #141413;
    font-weight: 700;
  }

  .mark {
    position: absolute;
    display: inline-flex;
    align-items: center;
    padding: 1px 2px;
    border-radius: 3px;
    background: rgb(20 20 19 / 0.8);
    font-size: 0.65rem;
    font-weight: 700;
    --icon-size: 0.75rem;
  }

  .best {
    left: 1px;
    top: 1px;
    color: #8ee3ad;
  }

  .flag {
    right: 1px;
    top: 1px;
  }

  .picked {
    color: #8ee3ad;
  }

  .refused {
    color: #ff9c90;
  }

  .rating {
    left: 1px;
    bottom: 1px;
    color: #ffd25e;
  }
</style>
