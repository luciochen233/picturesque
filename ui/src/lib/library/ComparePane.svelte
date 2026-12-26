<script lang="ts">
  import { t } from "../i18n";
  import Icon from "../components/Icon.svelte";
  import CompareFrame from "./CompareFrame.svelte";
  import type { FramePool } from "./compare-frames.svelte";
  import { PaneGestures } from "./compare-gestures";
  import { place, pointAt, type Point } from "./compare-geometry";
  import type { ComparePhotos } from "./compare-photos.svelte";
  import type { CompareState } from "./compare-state.svelte";
  import { isPair, pairSetting, viewLabel } from "./pair-view.svelte";

  interface Props {
    role: "pick" | "candidate";
    /** The photo shown. */
    id: number;
    photos: ComparePhotos;
    compare: CompareState;
    pool: FramePool;
    /** The keys act on this pane. */
    active: boolean;
    /** 1-based position among the candidates. */
    position?: number;
    /** Ranking score in the series (0–1), when known. */
    score: number | null;
    /** Photos are flipping through this pane. */
    playing?: boolean;
    /** The next photo to flip to is still loading. */
    waiting?: boolean;
    onactivate: () => void;
    /** Moves all panes by a fraction of the photo. */
    onpan: (dx: number, dy: number) => void;
    onzoom: (at?: Point) => void;
    /** Shows the next or previous candidate. */
    onstep?: (delta: 1 | -1) => void;
    onpromote?: () => void;
  }

  let {
    role,
    id,
    photos,
    compare,
    pool,
    active,
    position,
    score,
    playing = false,
    waiting = false,
    onactivate,
    onpan,
    onzoom,
    onstep,
    onpromote,
  }: Props = $props();

  /** Moving on this soon (ms) does not load the full-size image. */
  const SHARP_DELAY = 150;

  const photo = $derived(photos.byId[id]);
  let width = $state(0);
  let height = $state(0);
  const pane = $derived({ width, height });
  $effect(() => {
    compare.pane = pane;
  });

  // The full image takes about 180 MB: only for the photo shown, once it
  // stays. Until then the preview fills the same box.
  let settledId = $state<number | null>(null);
  const wanted = $derived(compare.zoomed && !playing ? id : null);
  $effect(() => {
    const next = wanted;
    const timer = setTimeout(() => (settledId = next), SHARP_DELAY);
    return () => clearTimeout(timer);
  });

  const gestures = new PaneGestures({
    get zoomed() {
      return compare.zoomed;
    },
    pan(dx, dy) {
      const size = photos.sizeOf(id);
      if (size) onpan(-dx / size.width, -dy / size.height);
    },
    step: (delta) => onstep?.(delta),
    tap: () => onactivate(),
  });

  function onpointerdown(e: PointerEvent) {
    if (e.button !== 0) return;
    gestures.down(e.clientX, e.clientY);
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  }

  function onwheel(e: WheelEvent) {
    // Also keeps a sideways swipe from going back in the page history.
    if (compare.zoomed || Math.abs(e.deltaX) > Math.abs(e.deltaY))
      e.preventDefault();
    gestures.wheel(e);
  }

  function ondblclick(e: MouseEvent) {
    const size = photos.sizeOf(id);
    if (!size || compare.zoomed) return onzoom();
    const view = (e.currentTarget as HTMLElement).getBoundingClientRect();
    onzoom(
      pointAt(
        place(pane, size, false, compare.center),
        e.clientX - view.left,
        e.clientY - view.top,
      ),
    );
  }
</script>

<div
  class="pane"
  class:active
  data-testid="compare-pane"
  data-role={role}
  data-photo-id={id}
  data-active={active}
>
  <div
    class="view"
    class:zoomed={compare.zoomed}
    role="presentation"
    bind:clientWidth={width}
    bind:clientHeight={height}
    {onpointerdown}
    onpointermove={(e) => gestures.move(e.clientX, e.clientY)}
    onpointerup={() => gestures.up()}
    onpointercancel={() => gestures.cancel()}
    {onwheel}
    {ondblclick}
    data-testid={compare.zoomed ? "compare-zoomed" : "compare-fitted"}
  >
    {#if !photo}
      <p class="muted">
        {photos.loaded ? t("compare.missing") : t("common.loading")}
      </p>
    {/if}
    {#each pool.slots as slot, k (k)}
      {@const slotPhoto = slot === null ? undefined : photos.byId[slot]}
      {#if slotPhoto}
        <CompareFrame
          photo={slotPhoto}
          size={photos.sizeOf(slotPhoto.id)}
          {pane}
          {compare}
          shown={slotPhoto.id === id}
          idle={compare.zoomed && !playing}
          ready={pool.isReady(slotPhoto.id)}
          broken={pool.isBroken(slotPhoto.id)}
          sharp={slotPhoto.id === wanted && slotPhoto.id === settledId}
          onsettled={(ok) => pool.settle(slotPhoto.id, ok)}
          onmeasure={(size, full) => photos.measure(slotPhoto.id, size, full)}
        />
      {/if}
    {/each}
    {#if waiting}<p class="muted late">{t("common.loading")}</p>{/if}
  </div>
  <div class="caption">
    <span class="role" title={active ? t("compare.active") : undefined}
      >{role === "pick" ? t("compare.yourPick") : t("compare.candidate")}</span
    >
    {#if position !== undefined}<span class="position">{position}</span>{/if}
    {#if photo}
      <span class="name" title={photo.file_name}>{photo.file_name}</span>
      {#if score !== null}
        <span class="muted wide" title={t("compare.scoreTitle")}
          >{t("compare.score", { percent: Math.round(score * 100) })}</span
        >
      {/if}
      {#if photo.rating > 0}<span
          class="stars"
          role="img"
          aria-label={t("count.stars", { count: photo.rating })}
          >{#each { length: photo.rating }, i (i)}<Icon
              name="star"
            />{/each}</span
        >{/if}
      {#if isPair(photo)}<span
          class="badge wide"
          title={t("compare.pairTitle", {
            shown: viewLabel(photo, pairSetting.view),
          })}
          data-testid="compare-pair"
          >{t("compare.pair", { image: viewLabel(photo, "image") })}</span
        >{/if}
      {#if photo.flag === "pick"}<span class="badge pick"
          ><Icon name="check" /> {t("compare.pick")}</span
        >{/if}
      {#if photo.flag === "reject"}<span class="badge reject"
          ><Icon name="x-mark" /> {t("compare.rejected")}</span
        >{/if}
      {#if photo.best_in_series}<span
          class="badge best"
          data-testid="compare-best"
          ><Icon name="star" /> {t("compare.best")}</span
        >{/if}
    {/if}
    {#if active}<span class="muted hint">{t("compare.active")}</span>{/if}
    {#if onpromote}
      <button
        type="button"
        class="promote"
        onclick={onpromote}
        title={t("compare.promoteTitle")}
        data-testid="compare-promote">{t("compare.promote")}</button
      >
    {/if}
  </div>
</div>

<style>
  .pane {
    min-width: 0;
    min-height: 0;
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto;
    border: 3px solid #262624;
    border-radius: 6px;
    overflow: hidden;
    background: #151514;
    container-type: inline-size;
  }

  .pane.active {
    border-color: #ececea;
  }

  .view {
    position: relative;
    min-height: 0;
    display: grid;
    place-items: center;
    touch-action: none;
  }

  .view.zoomed {
    cursor: grab;
  }

  .view.zoomed:active {
    cursor: grabbing;
  }

  .caption {
    height: 2.4rem;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0 0.4rem;
    font-size: 0.8rem;
    white-space: nowrap;
  }

  .role {
    padding: 0.15rem 0.5rem;
    border: 1px solid #6b6b66;
    border-radius: 4px;
    font-weight: 700;
  }

  .active .role {
    background: #ececea;
    border-color: #ececea;
    color: #141413;
  }

  .position {
    font-weight: 700;
  }

  .name {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .muted {
    color: #9a9a94;
  }

  .hint {
    display: none;
  }

  .promote {
    margin-left: auto;
    flex-shrink: 0;
    padding: 0.25rem 0.7rem;
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-fg);
    font-weight: 600;
  }

  .promote:hover {
    background: color-mix(in srgb, var(--accent) 85%, #fff);
  }

  .view > .late {
    position: absolute;
    z-index: 2;
    left: 0.6rem;
    top: 0.6rem;
    margin: 0;
    padding: 0.2rem 0.6rem;
    border-radius: 999px;
    background: rgb(20 20 19 / 0.85);
    font-size: 0.78rem;
    animation: appear 1ms 400ms both;
  }

  @keyframes appear {
    from {
      opacity: 0;
    }
  }

  .stars {
    display: inline-flex;
    color: #ffd25e;
    --icon-size: 0.85rem;
  }

  .badge {
    display: inline-flex;
    align-items: center;
    gap: 0.2em;
    --icon-size: 0.85rem;
    padding: 1px 6px;
    border-radius: 4px;
    font-weight: 700;
    font-size: 0.72rem;
  }

  .badge.pick,
  .badge.best {
    background: var(--accent);
    color: var(--accent-fg);
  }

  .badge.reject {
    background: var(--danger);
    color: #fff;
  }

  @container (min-width: 640px) {
    .hint {
      display: inline;
    }
  }

  @container (max-width: 460px) {
    .wide {
      display: none;
    }
  }
</style>
