<script lang="ts">
  import { t } from "../i18n";
  import Icon from "../components/Icon.svelte";
  import type { SeriesCut } from "./series-cut.svelte";

  /** Splits a series right before the current photo, and shows where while
   * it is pointed at. Says what is missing when it cannot. */
  interface Props {
    cut: SeriesCut;
    /** Only for this series (the button on its card). */
    seriesId?: number | null;
    /** Little room: only the icon. */
    narrow?: boolean;
    testid: string;
  }

  let { cut, seriesId, narrow = false, testid }: Props = $props();

  const blocked = $derived(cut.blocked(seriesId));
  const title = $derived(blocked ?? t("group.splitTitle"));

  let hovered = $state(false);
  let focused = $state(false);
  const aiming = $derived(blocked === null && (hovered || focused));
  $effect(() => {
    if (!aiming) return;
    cut.aimed = true;
    return () => (cut.aimed = false);
  });
  // A button that cannot be pressed loses the focus without saying so.
  $effect(() => {
    if (blocked !== null) focused = false;
  });
</script>

<!-- Around the button, because a disabled one hears no pointer. -->
<span
  class="split"
  role="presentation"
  {title}
  onpointerenter={() => (hovered = true)}
  onpointerleave={() => (hovered = false)}
>
  <button
    onclick={() => void cut.split()}
    onfocus={(e) => (focused = e.currentTarget.matches(":focus-visible"))}
    onblur={() => (focused = false)}
    disabled={blocked !== null}
    {title}
    aria-label={t("group.split")}
    data-testid={testid}
    ><Icon name="scissors" />{#if !narrow}{t("group.split")}{/if}</button
  >
</span>

<style>
  .split {
    display: inline-flex;
  }

  .split:has(button:disabled) {
    cursor: not-allowed;
  }

  button {
    height: var(--action-height, 2rem);
    padding: var(--action-padding, 0.2rem 0.7rem);
    font-size: var(--action-font, 0.85rem);
  }

  button:disabled {
    pointer-events: none;
  }
</style>
