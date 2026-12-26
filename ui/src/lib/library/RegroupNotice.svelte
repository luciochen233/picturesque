<script lang="ts">
  import { t } from "../i18n";
  import Icon from "../components/Icon.svelte";

  /** What the last merge or split of series did, with a way back. */
  interface Props {
    /** What happened, or `null`. */
    notice: string | null;
    /** What went wrong, or `null`. */
    error: string | null;
    /** Why a key did nothing, or `null`. */
    hint?: string | null;
    /** A change is under way. */
    working: boolean;
    /** Above the loupe, which covers the timeline. */
    raised?: boolean;
    onundo: () => void;
    onclose: () => void;
  }

  let {
    notice,
    error,
    hint = null,
    working,
    raised = false,
    onundo,
    onclose,
  }: Props = $props();
</script>

<!-- Always there, so that screen readers announce what appears in it. -->
<div class="place" class:raised role="status" aria-live="polite">
  {#if working}
    <div class="notice working" data-testid="regroup-working">
      {t("group.working")}
    </div>
  {:else if error ?? notice ?? hint}
    <div class="notice" class:error data-testid="regroup-notice">
      {#if error}<Icon name="exclamation-triangle" />{/if}
      <span>{error ?? notice ?? hint}</span>
      {#if notice && !error}
        <button onclick={onundo} data-testid="regroup-undo"
          ><Icon name="arrow-uturn-left" /> {t("common.undo")}</button
        >
      {/if}
      <button
        class="close"
        onclick={onclose}
        aria-label={t("common.dismiss")}
        title={t("common.dismiss")}><Icon name="x-mark" /></button
      >
    </div>
  {/if}
</div>

<style>
  .place {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 1rem;
    z-index: 5;
    display: flex;
    justify-content: center;
    padding: 0 1rem;
    pointer-events: none;
  }

  /* Clear of the loupe's ribbon and bar. */
  .place.raised {
    position: fixed;
    bottom: 9.5rem;
    z-index: 12;
  }

  .notice {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    max-width: 46rem;
    padding: 0.5rem 0.6rem 0.5rem 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow-lg);
    font-size: 0.9rem;
    pointer-events: auto;
    animation: rise-in var(--dur) var(--ease-out);
  }

  /* Only when it takes a moment. */
  .notice.working {
    padding-right: 1rem;
    animation-delay: 150ms;
    animation-fill-mode: backwards;
  }

  .notice.error {
    border-color: var(--danger);
    color: var(--danger);
  }

  button {
    flex-shrink: 0;
    padding: 0.2rem 0.7rem;
    font-size: 0.85rem;
  }

  .close {
    border: none;
    background: none;
    padding: 0.3rem;
    color: var(--muted);
  }
</style>
