<script lang="ts">
  import { t } from "../i18n";
  import { imageUrl, type PhotoSummary } from "../api";
  import { loadImage } from "./compare-decode";
  import { place, type Size } from "./compare-geometry";
  import type { CompareState } from "./compare-state.svelte";
  import { photoUrl } from "./pair-view.svelte";

  /**
   * One photo of a pane's stack. It stays below the shown one until its
   * turn, laid out and painted, so putting it on top cannot flash.
   */
  interface Props {
    photo: PhotoSummary;
    /** Full size of the photo, once known. */
    size: Size | null;
    pane: Size;
    compare: CompareState;
    shown: boolean;
    /** Need not be painted while covered, so that panning stays smooth. */
    idle: boolean;
    /** The preview has been decoded / cannot be loaded. */
    ready: boolean;
    broken: boolean;
    /** Lay the full-size image over the preview. */
    sharp: boolean;
    onsettled: (ok: boolean) => void;
    onmeasure: (size: Size, full: boolean) => void;
  }

  let {
    photo,
    size,
    pane,
    compare,
    shown,
    idle,
    ready,
    broken,
    sharp,
    onsettled,
    onmeasure,
  }: Props = $props();

  // Strings, so that a decision on the photo does not load it again.
  const thumb = $derived(imageUrl(photo.id, "grid"));
  const preview = $derived(photoUrl(photo, "preview"));
  const fullUrl = $derived(sharp ? photoUrl(photo, "full") : null);

  let full = $state<"loading" | "ready" | "broken">("loading");
  $effect.pre(() => {
    void fullUrl;
    full = "loading";
  });

  /** Preview and full image share one box: only the sharpness changes. */
  const box = $derived.by(() => {
    if (!size || pane.width <= 0 || pane.height <= 0) return "";
    const p = place(pane, size, compare.zoomed, compare.center);
    return `width:${p.width}px;height:${p.height}px;transform:translate(${p.left}px,${p.top}px)`;
  });

  function previewSettled(ok: boolean, natural: Size) {
    if (ok) onmeasure(natural, false);
    onsettled(ok);
  }

  function fullSettled(ok: boolean, natural: Size) {
    if (ok) onmeasure(natural, true);
    full = ok ? "ready" : "broken";
  }
</script>

<div
  class="frame"
  class:shown
  class:idle={idle && !shown}
  class:rejected={photo.flag === "reject"}
  aria-hidden={!shown}
  data-testid="compare-frame"
  data-photo-id={photo.id}
  data-shown={shown}
  data-ready={ready}
>
  {#if !ready}
    <!-- The grid's small image is there at once. -->
    <img
      class:unplaced={!box}
      style={box}
      src={thumb}
      alt=""
      draggable="false"
    />
  {/if}
  <img
    class="preview"
    class:unplaced={!box}
    class:pending={!ready}
    style={box}
    alt={photo.file_name}
    decoding="sync"
    draggable="false"
    {@attach loadImage(preview, previewSettled)}
  />
  {#if fullUrl}
    <img
      class="full"
      class:unplaced={!box}
      class:pending={full !== "ready"}
      style={box}
      alt=""
      decoding="sync"
      draggable="false"
      data-testid="compare-full"
      data-ready={full === "ready"}
      {@attach loadImage(fullUrl, fullSettled)}
    />
  {/if}
  {#if !shown}
    <!-- Notes are about the photo on top. -->
  {:else if broken}
    <p class="note" data-testid="compare-broken">{t("compare.broken")}</p>
  {:else if fullUrl && full !== "ready"}
    <p class="note late">
      {full === "broken" ? t("compare.noFull") : t("compare.loadingFull")}
    </p>
  {/if}
</div>

<style>
  /* Opaque and on its own layer: the browser paints it while covered. */
  .frame {
    position: absolute;
    inset: 0;
    z-index: 0;
    overflow: hidden;
    contain: strict;
    background: #151514;
    will-change: transform;
  }

  .frame.shown {
    z-index: 1;
  }

  .frame.idle {
    visibility: hidden;
  }

  img {
    position: absolute;
    left: 0;
    top: 0;
    max-width: none;
    object-fit: contain;
    user-select: none;
    -webkit-user-drag: none;
  }

  img.unplaced {
    width: 100%;
    height: 100%;
  }

  img.pending {
    visibility: hidden;
  }

  .rejected img {
    opacity: 0.4;
  }

  .note {
    position: absolute;
    left: 50%;
    bottom: 1rem;
    transform: translateX(-50%);
    margin: 0;
    padding: 0.3rem 0.8rem;
    border-radius: 999px;
    background: rgb(20 20 19 / 0.85);
    color: #d5d5cf;
    font-size: 0.8rem;
    white-space: nowrap;
  }

  /* Only a wait worth mentioning. */
  .note.late {
    animation: appear 1ms 400ms both;
  }

  @keyframes appear {
    from {
      opacity: 0;
    }
  }
</style>
