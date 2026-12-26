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
      {t("library.noMatchSearch", { search: filters.search })}
    {:else if opened && !filters.active}
      {t("views.empty")}
    {:else}
      {t("library.noMatch")}
    {/if}
  </p>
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
</style>
