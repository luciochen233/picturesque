<script lang="ts">
  import { t } from "../i18n";
  import type { Filters } from "./filters.svelte";

  /** In place of the timeline when it has no photos. */
  interface Props {
    filters: Filters;
    /** Whether a day or a project is open. */
    opened: boolean;
  }

  let { filters, opened }: Props = $props();
</script>

<div class="no-match">
  <p class="muted" data-testid="no-match">
    {#if filters.search}
      {t(
        filters.chips.length > 1
          ? "library.noMatchBoth"
          : "library.noMatchSearch",
        { search: filters.search },
      )}
    {:else if opened && !filters.active}
      {t("views.empty")}
    {:else}
      {t("library.noMatch")}
    {/if}
  </p>
  {#if filters.search}
    <p class="muted hint" data-testid="no-match-hint">
      {t("library.searchHint")}
    </p>
  {/if}
  {#if filters.active}
    <button onclick={() => filters.clear()} data-testid="no-match-clear"
      >{t("library.clearFilters")}</button
    >
  {/if}
</div>

<style>
  .no-match {
    margin-top: 3rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.6rem;
  }

  p {
    margin: 0;
  }

  .hint {
    font-size: 0.9rem;
  }
</style>
