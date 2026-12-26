<script lang="ts">
  import { t } from "../i18n";
  import Icon from "../components/Icon.svelte";
  import type { Projects } from "./projects.svelte";

  /** What the last change to the projects did, with a way back, or why it
   * failed. */
  interface Props {
    projects: Projects;
  }

  let { projects }: Props = $props();
</script>

<!-- Always there, so that screen readers announce what appears in it. -->
<div class="place" role="status" aria-live="polite">
  {#if projects.failed ?? projects.notice}
    <div
      class="notice"
      class:error={projects.failed}
      data-testid="project-notice"
    >
      {#if projects.failed}<Icon name="exclamation-triangle" />{/if}
      <span>{projects.failed ?? projects.notice?.text()}</span>
      {#if !projects.failed}
        <button
          onclick={() => void projects.notice?.undo()}
          data-testid="project-undo"
          ><Icon name="arrow-uturn-left" /> {t("common.undo")}</button
        >
      {/if}
      <button
        class="close"
        onclick={() => projects.dismiss()}
        aria-label={t("common.dismiss")}
        title={t("common.dismiss")}><Icon name="x-mark" /></button
      >
    </div>
  {/if}
</div>

<style>
  .place {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 1.8rem;
    z-index: 5;
    display: flex;
    justify-content: center;
    padding: 0 1rem;
    pointer-events: none;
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
