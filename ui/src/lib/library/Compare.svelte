<script lang="ts">
  import { untrack } from "svelte";
  import { t } from "../i18n";
  import CompareBar from "./CompareBar.svelte";
  import CompareFilmstrip from "./CompareFilmstrip.svelte";
  import ComparePane from "./ComparePane.svelte";
  import { FlipPlayer } from "./compare-flip.svelte";
  import { FramePool, frameWindow } from "./compare-frames.svelte";
  import type { Point, Size } from "./compare-geometry";
  import {
    compareAction,
    fieldTakes,
    onTop,
    type CompareAction,
  } from "./compare-keys";
  import { ComparePhotos } from "./compare-photos.svelte";
  import { CompareState } from "./compare-state.svelte";
  import { startingAt, warmPreviews } from "./compare-warm";
  import { coverPage } from "./cover";
  import type { Culling } from "./culling.svelte";
  import { persistentStorageOrNull } from "./filters.svelte";
  import { photoUrl } from "./pair-view.svelte";
  import type { PhotoView } from "./view-switch";

  interface Props {
    /** The photos to compare, in order: a whole series or a selection. */
    ids: number[];
    /** The photo pinned on the left; the first one by default. */
    pickId?: number;
    /** The candidate to start on; the first that is not the pick. */
    activeId?: number;
    /** Ranking scores by photo id, when comparing a series. */
    scores?: Record<number, number | null>;
    culling: Culling;
    /** Closes the view; gets the photo that was active. */
    onclose: (activeId: number | undefined) => void;
    /** Opens another view on the active photo, with the pick kept. */
    onview?: (
      view: PhotoView,
      activeId: number | undefined,
      pickId: number | undefined,
    ) => void;
  }

  let {
    ids,
    pickId,
    activeId,
    scores = {},
    culling,
    onclose,
    onview,
  }: Props = $props();

  // The view is recreated for each comparison, so the initial props suffice.
  // svelte-ignore state_referenced_locally
  const compare = new CompareState(ids, pickId, activeId);
  // svelte-ignore state_referenced_locally
  const photos = new ComparePhotos(ids);

  // One stack of images for the pick and one per candidate pane.
  const pickPool = new FramePool();
  const pools = [0, 1, 2].map(() => new FramePool(() => player.poke()));
  const player: FlipPlayer = new FlipPlayer(
    {
      next: () => compare.following(usable),
      ready: (id) => pools[0]!.isReady(id),
      show: (id) => showCandidate(id),
    },
    persistentStorageOrNull(),
  );

  /** Whether flipping through should show the photo at all. */
  function usable(id: number): boolean {
    return !pools[0]!.isBroken(id) && (!photos.loaded || !!photos.byId[id]);
  }

  /** While flipping through, the keys stay on the pane they were on. */
  function showCandidate(id: number) {
    const onPick = compare.activePane === "pick";
    compare.select(id);
    if (onPick && compare.pickId !== undefined) compare.select(compare.pickId);
  }

  /** Candidates on screen; flipping through always uses one large pane. */
  const shown = $derived(
    compare.layout === "duel" || player.playing
      ? compare.candidateId === undefined
        ? []
        : [compare.candidateId]
      : compare.visible,
  );

  $effect.pre(() => {
    const { candidates, pickId, candidateId } = compare;
    // The candidate is ready below the pick, in case it takes its place.
    const next = player.playing ? undefined : candidateId;
    pickPool.want([pickId, next].filter((id) => id !== undefined));
    pools.forEach((pool, k) =>
      pool.want(
        frameWindow(
          candidates,
          shown[k] === undefined ? -1 : candidates.indexOf(shown[k]),
          player.playing,
        ),
      ),
    );
  });

  let warming: () => void = () => {};
  $effect(() => {
    const stop = culling.subscribe((decisions) => photos.apply(decisions));
    let open = true;
    untrack(
      () =>
        void photos.load().then(() => {
          player.poke();
          if (open) warming = warmPreviews(previews());
        }),
    );
    return () => {
      open = false;
      warming();
      stop();
    };
  });

  /** Every candidate's preview, those coming up first. */
  function previews(): string[] {
    return startingAt(compare.candidates, compare.index)
      .map((id) => photos.byId[id])
      .filter((photo) => photo !== undefined)
      .map((photo) => photoUrl(photo, "preview"));
  }

  $effect(() => {
    const visibility = () =>
      document.hidden ? player.pause() : player.resume();
    visibility();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      player.stop();
    };
  });

  $effect(coverPage);

  // The keyboard belongs to the view while it is open.
  let root = $state<HTMLElement>();
  $effect(() => {
    const before = document.activeElement;
    root?.focus({ preventScroll: true });
    return () => {
      if (before instanceof HTMLElement && before.isConnected)
        before.focus({ preventScroll: true });
    };
  });

  const title = $derived.by(() => {
    const count = t("count.photos", { count: compare.ids.length });
    if (!photos.loaded) return count;
    return t(photos.oneSeries ? "compare.series" : "compare.selection", {
      photos: count,
    });
  });
  const error = $derived(photos.error ?? culling.error);

  function sizes(): Size[] {
    return [compare.pickId, ...shown]
      .map((id) => photos.sizeOf(id))
      .filter((size) => size !== null);
  }
  const zoom = (at?: Point) => compare.toggleZoom(at, sizes());
  const pan = (dx: number, dy: number) => compare.pan(dx, dy, sizes());

  function select(id: number) {
    player.stop();
    compare.select(id);
  }

  function step(delta: 1 | -1) {
    player.stop();
    compare.move(delta);
  }

  function toggleLayout() {
    player.stop();
    compare.toggleLayout();
  }

  function promote(id = compare.candidateId) {
    if (id === undefined) return;
    select(id);
    const change = compare.promote();
    if (change) void photos.promoted(change.pickId, change.oldPickId);
  }

  /** The photo a decision is for. Photos flipping by stop first, so what is
   * decided stays on screen. */
  function decided() {
    if (compare.activePane === "candidate") player.stop();
    const id = compare.activeId;
    return id === undefined ? undefined : photos.byId[id];
  }

  function run(action: CompareAction): void {
    switch (action.type) {
      case "undo":
        return void culling.undo();
      case "redo":
        return void culling.redo();
      case "close":
        return compare.zoomed ? zoom() : close();
      case "layout":
        return toggleLayout();
      case "zoom":
        return zoom();
      case "flip":
        return player.toggle();
      case "promote":
        return promote();
      case "step":
        return step(action.delta);
      case "speed":
        player.rate += action.delta;
        return;
      case "pan":
        return pan(action.dx, action.dy);
      case "first":
      case "last":
        player.stop();
        return compare.moveTo(
          action.type === "first" ? 0 : compare.candidates.length - 1,
        );
      case "view":
        return show(action.view);
      case "none":
        return;
    }
    const photo = decided();
    if (!photo) return;
    if (action.type === "flag") void culling.flagPhotos([photo], action.flag);
    else if (action.type === "rate")
      void culling.ratePhotos([photo], action.rating);
    else void photos.toggleBest(photo.id);
  }

  function close() {
    onclose(compare.activeId);
  }

  function show(view: PhotoView) {
    if (view === "compare") return;
    player.stop();
    onview?.(view, compare.activeId, compare.pickId);
  }

  function onkeydown(e: KeyboardEvent) {
    // A dialog above this view (Help) has the keys.
    if (!onTop(root)) return;
    if (fieldTakes(e.target, e.key)) return;
    const action = compareAction(e, compare.zoomed);
    if (!action) return;
    // Also keeps Space and Enter from pressing a focused button.
    e.preventDefault();
    e.stopPropagation();
    run(action);
  }
</script>

<svelte:window {onkeydown} />

<div
  class="compare"
  role="dialog"
  aria-modal="true"
  aria-label={t("compare.label")}
  tabindex="-1"
  bind:this={root}
  data-testid="compare"
>
  <CompareBar
    {title}
    {compare}
    {player}
    onhome={close}
    onview={show}
    onlayout={toggleLayout}
    onzoom={() => zoom()}
    onflip={() => player.toggle()}
  />
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <div
    class="panes"
    data-panes={shown.length + 1}
    data-layout={compare.layout}
    data-playing={player.playing}
  >
    {#if compare.pickId !== undefined}
      <ComparePane
        role="pick"
        id={compare.pickId}
        {photos}
        {compare}
        pool={pickPool}
        active={compare.activePane === "pick"}
        score={scores[compare.pickId] ?? null}
        onactivate={() => compare.select(compare.pickId!)}
        onpan={pan}
        onzoom={zoom}
      />
    {/if}
    {#each shown as id, k (k)}
      <ComparePane
        role="candidate"
        {id}
        {photos}
        {compare}
        pool={pools[k]!}
        active={id === compare.activeId}
        position={compare.candidates.indexOf(id) + 1}
        score={scores[id] ?? null}
        playing={player.playing}
        waiting={player.waiting}
        onactivate={() => select(id)}
        onpan={pan}
        onzoom={zoom}
        onstep={step}
        onpromote={() => promote(id)}
      />
    {/each}
  </div>
  {#if compare.candidates.length === 0}
    <p class="alone" data-testid="compare-alone">{t("compare.alone")}</p>
  {:else}
    <CompareFilmstrip {photos} {compare} onselect={select} onstep={step} />
  {/if}
</div>

<style>
  .compare {
    position: fixed;
    inset: 0;
    z-index: 10;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    padding: 0.5rem;
    background: #0d0d0c;
    color: #ececea;
    outline: none;
  }

  .panes {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    gap: 0.45rem;
  }

  /* Equal panes without a hole: 2 and 3 in a row, 4 in a square. */
  .panes[data-panes="2"],
  .panes[data-panes="4"] {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .panes[data-panes="3"] {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .panes[data-panes="4"] {
    grid-template-rows: repeat(2, minmax(0, 1fr));
  }

  .error {
    margin: 0;
    padding: 0.4rem 0.8rem;
    border-radius: 6px;
    background: #4a1d18;
    color: #ffd9d3;
    font-size: 0.85rem;
  }

  .alone {
    margin: 0;
    padding: 0.6rem;
    text-align: center;
    color: #9a9a94;
  }
</style>
