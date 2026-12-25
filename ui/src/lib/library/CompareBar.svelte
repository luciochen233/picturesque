<script lang="ts">
  import { t, type MessageKey } from "../i18n";
  import Icon from "../components/Icon.svelte";
  import { FLIP_RATE, type FlipPlayer } from "./compare-flip.svelte";
  import type { CompareLayout, CompareState } from "./compare-state.svelte";
  import HomeButton from "./HomeButton.svelte";
  import ViewSwitch from "./ViewSwitch.svelte";
  import type { PhotoView } from "./view-switch";

  /** The compare view's top bar. */
  interface Props {
    title: string;
    compare: CompareState;
    player: FlipPlayer;
    onhome: () => void;
    onview: (view: PhotoView) => void;
    onlayout: () => void;
    onzoom: () => void;
    onflip: () => void;
  }

  let {
    title,
    compare,
    player,
    onhome,
    onview,
    onlayout,
    onzoom,
    onflip,
  }: Props = $props();

  const LAYOUTS: [CompareLayout, MessageKey & `compare.${CompareLayout}`][] = [
    ["duel", "compare.duel"],
    ["four", "compare.four"],
  ];

  const total = $derived(compare.candidates.length);
  const position = $derived(compare.index + 1);

  /** The slider is being moved with the mouse: give the keys back after. */
  let sliding = false;
  function release(e: Event) {
    if (sliding) (e.currentTarget as HTMLElement).blur();
    sliding = false;
  }
</script>

<header class="bar">
  <HomeButton onclick={onhome} testid="compare-home" />
  <ViewSwitch view="compare" {onview} />
  <h2 class="title" {title}>{title}</h2>
  {#if total > 0}
    <span
      class="position"
      title={t("compare.position", { position, total })}
      data-testid="compare-position">{position} / {total}</span
    >
  {/if}
  <span
    class="switch"
    role="group"
    aria-label={t("compare.layout")}
    data-testid="compare-layout"
  >
    {#each LAYOUTS as [layout, label] (layout)}
      <button
        type="button"
        aria-pressed={compare.layout === layout}
        title={t("compare.layoutTitle")}
        onclick={() => compare.layout !== layout && onlayout()}
        data-testid={`compare-layout-${layout}`}>{t(label)}</button
      >
    {/each}
  </span>
  <button
    type="button"
    onclick={onzoom}
    aria-pressed={compare.zoomed}
    title={t("compare.zoomTitle")}
    data-testid="compare-zoom"
    ><Icon name="magnifying-glass-plus" />
    {compare.zoomed ? t("compare.fit") : t("compare.full")}</button
  >
  <button
    type="button"
    class="flip"
    onclick={onflip}
    disabled={total < 2}
    aria-pressed={player.playing}
    title={t("compare.flipTitle")}
    data-testid="compare-flip"
    ><Icon name={player.playing ? "pause" : "play"} />
    {player.playing ? t("compare.stop") : t("compare.flip")}</button
  >
  <label class="speed" title={t("compare.speedTitle")}>
    <input
      type="range"
      min={FLIP_RATE.min}
      max={FLIP_RATE.max}
      step="1"
      value={player.rate}
      aria-label={t("compare.speed")}
      oninput={(e) => (player.rate = e.currentTarget.valueAsNumber)}
      onpointerdown={() => (sliding = true)}
      onpointerup={release}
      onchange={release}
      data-testid="compare-speed"
    />
    <span data-testid="compare-rate"
      >{t("compare.rate", { rate: player.rate })}</span
    >
  </label>
</header>

<style>
  .bar {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.85rem;
    white-space: nowrap;
    container: views / inline-size;
  }

  .title {
    flex: 1 1 0;
    min-width: 0;
    margin-left: 0.3rem;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 1rem;
  }

  .position {
    min-width: 3.6rem;
    text-align: center;
    font-size: 1rem;
    font-weight: 600;
  }

  .bar button {
    background: transparent;
    color: inherit;
    border-color: #3a3a36;
    padding: 0.35rem 0.7rem;
  }

  .bar button:hover:not(:disabled) {
    border-color: #6b6b66;
  }

  .bar button[aria-pressed="true"] {
    background: #ececea;
    border-color: #ececea;
    color: #141413;
  }

  .switch {
    display: flex;
  }

  .switch button:first-child {
    border-top-right-radius: 0;
    border-bottom-right-radius: 0;
  }

  .switch button:last-child {
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
    border-left: none;
  }

  /* As wide with "Stop" as with "Flip through": nothing jumps. */
  .bar .flip {
    min-width: 8.2rem;
    border-color: #9a9a94;
    font-weight: 600;
  }

  .speed {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .speed input {
    width: 5rem;
    padding: 0;
    accent-color: var(--accent);
  }

  .speed span {
    min-width: 3rem;
  }

  @media (max-width: 960px) {
    .bar {
      gap: 0.35rem;
      font-size: 0.78rem;
    }

    .bar button {
      padding: 0.35rem 0.5rem;
    }

    .title {
      font-size: 0.85rem;
    }

    .speed input {
      width: 3.6rem;
    }
  }
</style>
