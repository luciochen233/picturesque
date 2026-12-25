<script lang="ts">
  import type { PhotoSummary } from "../api";
  import HomeButton from "./HomeButton.svelte";
  import LoupeCull from "./LoupeCull.svelte";

  /** The top of the loupe: the way back to the grid, and the decision. */
  interface Props {
    photo: PhotoSummary | undefined;
    onflag?: (flag: PhotoSummary["flag"]) => void;
    onrate?: (rating: number) => void;
    autoAdvance?: boolean;
    onhome: () => void;
  }

  let {
    photo,
    onflag,
    onrate,
    autoAdvance = $bindable(false),
    onhome,
  }: Props = $props();
</script>

<div class="top">
  <HomeButton onclick={onhome} testid="loupe-home" />
  {#if photo}
    <LoupeCull {photo} {onflag} {onrate} bind:autoAdvance />
  {/if}
</div>

<style>
  /* Home on the left, the decision centred as long as there is room. */
  .top {
    position: absolute;
    top: 1rem;
    left: 1rem;
    right: 1rem;
    display: grid;
    grid-template-columns: minmax(max-content, 1fr) auto minmax(0, 1fr);
    justify-items: start;
    align-items: start;
    gap: 0.6rem;
    pointer-events: none;
  }

  .top > :global(*) {
    pointer-events: auto;
  }
</style>
