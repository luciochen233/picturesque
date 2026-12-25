<script lang="ts">
  import type { PhotoSummary } from "../api";
  import HomeButton from "./HomeButton.svelte";
  import LoupeCull from "./LoupeCull.svelte";
  import ViewSwitch from "./ViewSwitch.svelte";
  import type { PhotoView } from "./view-switch";

  /** The top of the loupe: the way back to the grid, the other views, and
   * the decision. */
  interface Props {
    photo: PhotoSummary | undefined;
    onflag?: (flag: PhotoSummary["flag"]) => void;
    onrate?: (rating: number) => void;
    autoAdvance?: boolean;
    onhome: () => void;
    /** Whether there is anything to compare the photo with. */
    comparable: boolean;
    onview: (view: PhotoView) => void;
  }

  let {
    photo,
    onflag,
    onrate,
    autoAdvance = $bindable(false),
    onhome,
    comparable,
    onview,
  }: Props = $props();
</script>

<div class="top">
  <div class="ways">
    <HomeButton onclick={onhome} testid="loupe-home" />
    <ViewSwitch view="preview" {comparable} {onview} />
  </div>
  {#if photo}
    <LoupeCull {photo} {onflag} {onrate} bind:autoAdvance />
  {/if}
</div>

<style>
  /* Home and the views on the left, the decision centred as long as there is room. */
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
    container: views / inline-size;
  }

  .ways {
    display: flex;
    gap: 0.5rem;
  }

  .top > :global(*) {
    pointer-events: auto;
  }
</style>
