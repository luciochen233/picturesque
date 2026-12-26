<script lang="ts">
  import { t } from "../i18n";
  import Icon from "../components/Icon.svelte";

  /** In the gap between two series cards of a day: joins exactly those two.
   * Quiet until it is pointed at. */
  interface Props {
    /** The height of the gap. */
    height: number;
    onmerge: () => void;
  }

  let { height, onmerge }: Props = $props();
</script>

<div class="between" style:height={`${height}px`} style:top={`${-height}px`}>
  <button
    onclick={onmerge}
    title={t("group.mergeBetweenTitle")}
    aria-label={t("group.mergeBetween")}
    data-testid="merge-between"><Icon name="link" /> {t("group.merge")}</button
  >
</div>

<style>
  .between {
    position: absolute;
    left: 0;
    right: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    /* Only the button takes the pointer. */
    pointer-events: none;
  }

  button {
    height: 1.4rem;
    padding: 0 0.7rem;
    border-color: transparent;
    border-radius: 999px;
    background: none;
    color: var(--muted);
    font-size: 0.75rem;
    line-height: 1;
    pointer-events: auto;
    --icon-size: 0.85rem;
  }

  button:hover:not(:disabled),
  button:focus-visible {
    border-color: var(--series);
    background: var(--series);
    color: var(--bg);
  }
</style>
