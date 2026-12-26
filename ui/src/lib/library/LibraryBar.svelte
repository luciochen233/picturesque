<script lang="ts">
  import { t } from "../i18n";
  import * as api from "../api";
  import Icon from "../components/Icon.svelte";
  import Reanalyze from "../analysis/Reanalyze.svelte";
  import LibraryStatus from "./LibraryStatus.svelte";
  import LibraryViewSwitch from "./LibraryViewSwitch.svelte";
  import RejectsDelete from "./RejectsDelete.svelte";
  import RejectsMove from "./RejectsMove.svelte";
  import SeriesTools from "./SeriesTools.svelte";
  import { seriesProgress } from "./progress";
  import type { AnalysisProgress } from "./analysis.svelte";
  import type { Culling } from "./culling.svelte";
  import type { Filters } from "./filters.svelte";
  import type { LibrarySearch } from "./library-search.svelte";
  import type { LibraryViews } from "./library-views.svelte";
  import type { PhotoProjects } from "./library-projects.svelte";
  import type { Regroup } from "./regroup.svelte";
  import type { Selection } from "./selection.svelte";
  import type { SeriesActions } from "./series-actions.svelte";
  import type { SeriesCut } from "./series-cut.svelte";
  import type { SidecarProgress } from "./sidecars.svelte";
  import type { LibraryStore } from "./store.svelte";

  /** The library's bar: filters, search, counts, view and actions. */
  interface Props {
    views: LibraryViews;
    store: LibraryStore;
    /** The loaded counts (the store's facets, once loaded). */
    facets: api.PhotoFacets;
    filters: Filters;
    search: LibrarySearch;
    selection: Selection;
    culling: Culling;
    series: SeriesActions;
    regroup: Regroup;
    cut: SeriesCut;
    projects: PhotoProjects;
    sidecars: SidecarProgress;
    analysis: AnalysisProgress;
    /** Ids of the selected photos that are loaded. */
    selectedIds: number[];
    inFolder: boolean;
    /** The open folder, and whether clearing it is allowed (ADR-0014). */
    folder: string | null;
    canClear: boolean;
    showFilters: boolean;
    /** The search box, focused by the `/` key. */
    searchInput?: HTMLInputElement;
    onexport: () => void;
    onfinish: () => void;
    onclear: () => void;
    onsettings?: () => void;
  }

  let {
    views,
    store,
    facets,
    filters,
    search,
    selection,
    culling,
    series,
    regroup,
    cut,
    projects,
    sidecars,
    analysis,
    selectedIds,
    inFolder,
    folder,
    canClear,
    showFilters = $bindable(),
    searchInput = $bindable(),
    onexport,
    onfinish,
    onclear,
    onsettings,
  }: Props = $props();

  /** The rest of a large selection is still being loaded. */
  const selecting = $derived(selectedIds.length < selection.size);
  /** Whether there is a photo for the actions to be about. */
  const chosen = $derived(selection.focus !== null || selection.size > 0);
</script>

<div class="bar">
  <LibraryViewSwitch
    current={views.current}
    onshow={(view) => views.show(view)}
  />
  <button
    class="small"
    aria-pressed={showFilters}
    onclick={() => (showFilters = !showFilters)}
    data-testid="toggle-filters"
    ><Icon name="funnel" /> {t("library.filters")}</button
  >
  <form
    class="search"
    role="search"
    onsubmit={(e) => {
      e.preventDefault();
      filters.search = search.text.trim();
    }}
  >
    <Icon name="magnifying-glass" /><input
      type="search"
      bind:value={search.text}
      bind:this={searchInput}
      placeholder={t("library.searchPlaceholder")}
      aria-label={t("library.searchLabel")}
      title={t("library.searchTitle")}
      data-testid="search"
      oninput={() => {
        // Clearing the box (also with its ✕) ends the search.
        if (!search.text) filters.search = "";
      }}
      onkeydown={(e) => {
        if (e.key === "Escape") {
          search.text = "";
          filters.search = "";
          searchInput?.blur();
        }
      }}
    />
  </form>
  <span data-testid="library-count"
    >{search.searching
      ? t("library.searching")
      : t("count.photos", { count: store.total })}</span
  >
  {#if !search.searching && seriesProgress(facets)}
    <span class="muted" data-testid="series-progress"
      >{seriesProgress(facets)}</span
    >
  {/if}
  {#if search.error}
    <span class="error-text" role="alert" data-testid="search-error"
      >{search.error}</span
    >
  {/if}
  {#each filters.chips as chip (chip.label)}
    <span class="chip"
      >{chip.label}
      <button
        aria-label={t("library.removeFilter", { filter: chip.label })}
        onclick={chip.clear}><Icon name="x-mark" /></button
      ></span
    >
  {/each}
  {#if filters.active}
    <button
      class="link"
      onclick={() => filters.clear()}
      data-testid="clear-filters">{t("library.clearAll")}</button
    >
  {/if}
  {#if views.browsing && selection.size > 0}
    <span class="muted" data-testid="selection-count"
      >{t(selecting ? "library.selectedLoading" : "library.selected", {
        count: selection.size,
      })}</span
    >
  {/if}
  {#if views.browsing}
    <div class="group" role="group" aria-label={t("library.view")}>
      {#if search.found}
        <!-- Another order would put unlikely matches first. -->
        <select
          class="small"
          disabled
          aria-label={t("library.sort")}
          title={t("library.sort.matchTitle")}
          data-testid="sort"
        >
          <option>{t("library.sort.match")}</option>
        </select>
      {:else}
        <select
          class="small"
          bind:value={
            () => views.sort(filters.sort), (sort) => (filters.sort = sort)
          }
          aria-label={t("library.sort")}
          data-testid="sort"
        >
          <option value="captured_desc">{t("library.sort.newest")}</option>
          <option value="captured_asc">{t("library.sort.oldest")}</option>
          {#if !views.grouped}
            <option value="imported_desc">{t("library.sort.imported")}</option>
            <option value="quality_desc">{t("library.sort.quality")}</option>
          {/if}
        </select>
      {/if}
      <button
        class="small"
        aria-pressed={filters.stacked}
        onclick={() => {
          filters.stacked = !filters.stacked;
          filters.expanded.clear();
        }}
        title={t("library.stackTitle")}
        data-testid="toggle-stack"
        ><Icon name="rectangle-stack" /> {t("library.stack")}</button
      >
    </div>
    {#if views.grouped}<SeriesTools {regroup} {cut} />{/if}
  {/if}
  <div class="group" role="group" aria-label={t("library.actions")}>
    {#if views.browsing}
      <button
        class="small"
        onclick={() => void series.openCompare()}
        disabled={!chosen}
        title={t("library.compareTitle")}
        data-testid="open-compare"
        ><Icon name="squares-2x2" /> {t("library.compare")}</button
      >
      <button
        class="small"
        onclick={() => void projects.add()}
        disabled={!chosen}
        title={t("library.addToProjectTitle")}
        data-testid="add-to-project-open"
        ><Icon name="folder-plus" /> {t("library.addToProject")}</button
      >
    {/if}
    <button
      class="small"
      class:primary={inFolder}
      onclick={() => onexport()}
      title={inFolder
        ? t("library.copyKeepersTitle")
        : t("library.exportTitle")}
      data-testid="open-export"
      ><Icon name={inFolder ? "document-duplicate" : "arrow-up-tray"} />
      {inFolder ? t("library.copyKeepers") : t("library.export")}</button
    >
    {#if views.browsing}
      <Reanalyze
        reanalyze={api.reanalyzePhotos}
        photoIds={selectedIds}
        small
        label={t("library.reanalyze")}
        disabled={selectedIds.length === 0 || selecting}
        title={t("library.reanalyzeTitle")}
      />
    {/if}
    {#if inFolder}
      <button
        class="small"
        onclick={() => onfinish()}
        title={t("library.finishTitle")}
        data-testid="open-finish"
        ><Icon name="check-circle" /> {t("library.finish")}</button
      >
    {/if}
    {#if inFolder && canClear && folder}
      <button
        class="small danger"
        onclick={() => onclear()}
        title={t("library.clearTitle")}
        data-testid="open-clear"
        ><Icon name="trash" /> {t("library.clear")}</button
      >
    {/if}
    <RejectsMove
      rejected={facets.flags.find((f) => f.flag === "reject")?.count ?? 0}
      onmoved={() => void store.refresh()}
    />
    {#if !inFolder}
      <RejectsDelete
        rejected={facets.flags.find((f) => f.flag === "reject")?.count ?? 0}
        ondeleted={() => void store.refresh()}
      />
    {/if}
  </div>
  <LibraryStatus {sidecars} {analysis} {series} {culling} {onsettings} />
</div>

<style>
  .group {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }

  .small {
    height: 2rem;
    padding: 0.2rem 0.7rem;
    font-size: 0.85rem;
  }

  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
    padding-bottom: 0.6rem;
    font-size: 0.9rem;
  }

  /* The magnifier sits inside the box, on the left. */
  .search {
    position: relative;
    display: flex;
    align-items: center;
    color: var(--muted);
    --icon-size: 1rem;
  }

  .search :global(.icon) {
    position: absolute;
    left: 0.55rem;
    pointer-events: none;
  }

  .search input {
    width: 14rem;
    height: 2rem;
    padding: 0.25rem 0.6rem 0.25rem 1.9rem;
    font-size: 0.88rem;
  }

  /* Clear folder deletes originals (after asking). */
  .danger {
    color: var(--danger);
  }

  .danger:hover:not(:disabled) {
    border-color: var(--danger);
    background: color-mix(in srgb, var(--danger) 10%, var(--surface));
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    padding: 0.1rem 0.2rem 0.1rem 0.6rem;
    border-radius: 999px;
    background: var(--surface-2);
    font-size: 0.82rem;
  }

  .chip button,
  .link {
    border: none;
    background: none;
    padding: 0.1rem 0.35rem;
    color: var(--muted);
    font-size: 0.82rem;
  }

  .chip button {
    display: inline-flex;
    padding: 0.2rem;
    border-radius: 999px;
    --icon-size: 0.9rem;
  }

  .chip button:hover,
  .link:hover {
    background: none;
    color: var(--fg);
  }

  .link {
    text-decoration: underline;
    text-underline-offset: 2px;
  }
</style>
