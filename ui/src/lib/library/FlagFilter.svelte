<script lang="ts">
  import { t } from "../i18n";
  import type { PhotoFacets, SuggestedReject } from "../api";
  import { SUGGESTED_LABELS } from "./filter-chips";
  import type { Filters } from "./filters.svelte";

  /** The user's flags and what the app suggests: photos with any of those
   * chosen. */
  interface Props {
    filters: Filters;
    facets: PhotoFacets;
    /** Turns every auto-picked photo into a pick. */
    onacceptauto?: () => void;
  }

  let { filters, facets, onacceptauto }: Props = $props();

  const FLAGS = [
    { flag: "pick", label: "filter.flag.pick" },
    { flag: "unflagged", label: "filter.flag.unflagged" },
    { flag: "reject", label: "filter.flag.reject" },
  ] as const;

  const SUGGESTED = Object.entries(SUGGESTED_LABELS) as [
    SuggestedReject,
    (typeof SUGGESTED_LABELS)[SuggestedReject],
  ][];

  const flagCount = (flag: string) =>
    facets.flags.find((f) => f.flag === flag)?.count ?? 0;
  const suggestedCount = (reason: SuggestedReject) =>
    facets.suggested_rejects.find((r) => r.value === reason)?.count ?? 0;
</script>

<div class="toggles">
  {#each FLAGS as { flag, label } (flag)}
    <button
      class:on={filters.flags.includes(flag)}
      aria-pressed={filters.flags.includes(flag)}
      onclick={() => filters.toggleFlag(flag)}
    >
      {t(label)} <span class="count">{flagCount(flag)}</span>
    </button>
    {#if flag === "pick"}
      <button
        class:on={filters.autoPicked}
        aria-pressed={filters.autoPicked}
        onclick={() => (filters.autoPicked = !filters.autoPicked)}
        title={t("filter.autoTitle")}
        data-testid="filter-auto-picked"
      >
        {t("filter.auto")} <span class="count">{facets.auto_picked}</span>
      </button>
    {/if}
  {/each}
</div>
{#if facets.auto_picked > 0 && onacceptauto}
  <button
    class="accept"
    onclick={onacceptauto}
    title={t("filter.acceptTitle")}
    data-testid="accept-auto-picks"
    >{t("filter.accept", { count: facets.auto_picked })}</button
  >
{/if}
<div class="suggested">
  <span>{t("filter.suggested")}</span>
  <div class="toggles" role="group" aria-label={t("filter.suggested")}>
    {#each SUGGESTED as [reason, label] (reason)}
      {@const on = filters.suggested.includes(reason)}
      <button
        class:on
        aria-pressed={on}
        onclick={() => filters.toggleSuggested(reason)}
        title={t(`${label}Title`)}
        data-testid={`filter-suggested-${reason}`}
      >
        {t(label)} <span class="count">{suggestedCount(reason)}</span>
      </button>
    {/each}
  </div>
</div>

<style>
  .suggested {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    margin-top: 0.4rem;
    font-size: 0.85rem;
  }

  .toggles {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  .toggles button {
    padding: 0.2rem 0.55rem;
    font-size: 0.82rem;
    border-radius: 999px;
  }

  .toggles button.on {
    background: var(--fg);
    color: var(--bg);
    border-color: var(--fg);
  }

  .count {
    opacity: 0.6;
  }

  .toggles button.on .count {
    opacity: 0.75;
  }

  .accept {
    margin-top: 0.4rem;
    padding: 0.2rem 0.55rem;
    font-size: 0.82rem;
    border-color: var(--accent);
    color: var(--accent);
  }

  .accept:hover:not(:disabled) {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, var(--surface));
  }
</style>
