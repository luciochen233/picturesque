<script lang="ts">
  import { tick } from "svelte";
  import { t } from "../i18n";
  import * as api from "../api";
  import ContextMenu from "../components/ContextMenu.svelte";
  import { AnalysisProgress } from "./analysis.svelte";
  import { SidecarProgress } from "./sidecars.svelte";
  import { allPhotos } from "./suggestions";
  import ClassicCompare from "./ClassicCompare.svelte";
  import Compare from "./Compare.svelte";
  import DarktableNote from "../session/DarktableNote.svelte";
  import Tour from "../tour/Tour.svelte";
  import { CULLING_TOUR } from "../tour/steps";
  import { Culling } from "./culling.svelte";
  import FilterPanel from "./FilterPanel.svelte";
  import { Filters, persistentStorageOrNull } from "./filters.svelte";
  import type { Layout } from "./layout";
  import LibraryBar from "./LibraryBar.svelte";
  import LibraryDialogs, { type Dialog } from "./LibraryDialogs.svelte";
  import LibraryEmpty from "./LibraryEmpty.svelte";
  import { LibraryCursor } from "./library-cursor.svelte";
  import { followEvents } from "./library-events";
  import { decide, libraryKey } from "./library-keys";
  import { LibraryMenu } from "./library-menu.svelte";
  import { LibrarySearch } from "./library-search.svelte";
  import Loupe from "./Loupe.svelte";
  import { Regroup } from "./regroup.svelte";
  import RegroupNotice from "./RegroupNotice.svelte";
  import { onSelectAll } from "./select-all";
  import { Selection } from "./selection.svelte";
  import { SeriesActions } from "./series-actions.svelte";
  import { Stacks } from "./stack";
  import { LibraryStore } from "./store.svelte";
  import Timeline from "./Timeline.svelte";
  import type { PhotoView } from "./view-switch";

  interface Props {
    /** Opens the import activity. */
    onimport?: () => void;
    /** Opens Settings (to download AI models). */
    onsettings?: () => void;
    /** Opens the setup wizard. */
    onsetup?: () => void;
    /** Whether an output (library) folder is set; importing waits for one. */
    hasLibrary?: boolean;
    /** Whether to show the culling tour (once photos are on screen). */
    tour?: boolean;
    /** Called when the tour is finished or skipped. */
    ontourend?: () => void;
    /** Whether photos are being imported. */
    importing?: boolean;
    store?: LibraryStore;
    selection?: Selection;
    /** Background analysis progress, shared with the header. */
    analysis?: AnalysisProgress;
    /** Whether a folder is culled in place (offers Finish folder). */
    inFolder?: boolean;
    /** The auto-pick colour label from the settings. */
    autoLabel?: api.ColorLabel | null;
    /** Opens the folder menu, to go on with the next folder. */
    onnextfolder?: () => void;
    /** The open folder, and whether clearing it is allowed (ADR-0014). */
    folder?: string | null;
    canClear?: boolean;
  }

  let {
    onimport,
    onsettings,
    onsetup,
    hasLibrary = true,
    tour = false,
    ontourend,
    importing = false,
    store = new LibraryStore(api),
    selection = new Selection(),
    analysis = new AnalysisProgress(api),
    inFolder = false,
    autoLabel = null,
    onnextfolder,
    folder = null,
    canClear = false,
  }: Props = $props();

  /** The open dialog of the bar. */
  let dialog = $state<Dialog | null>(null);

  const filters = new Filters(undefined, persistentStorageOrNull());
  const sidecars = new SidecarProgress(api);
  let showFilters = $state(true);
  let searchInput = $state<HTMLInputElement>();
  const search = $derived(
    new LibrarySearch(api, store, (text) => t("library.matching", { text })),
  );

  /** The timeline shows what the filters say once this is done. */
  let applied: Promise<void> = Promise.resolve();
  let lastView: string | null = null;
  let lastQuery: string | null = null;
  // Reload whenever the filters change.
  $effect(() => {
    const query = filters.toQuery();
    const text = filters.search;
    const key = JSON.stringify([query, text]);
    if (key === lastQuery) return;
    lastQuery = key;
    const view = JSON.stringify([{ ...query, expanded_series: null }, text]);
    // Expanding or stacking one series keeps the place in the timeline.
    if (view === lastView && !search.searching) {
      applied = store.updateFilter(query);
      return;
    }
    // Other photos: their places change, so the selection resets.
    if (lastView !== null) selection.clear();
    lastView = view;
    filters.save();
    search.text = text;
    applied = search.apply(query, text);
  });
  const stacks = $derived(
    new Stacks(filters, store, async () => {
      // The effect above runs first.
      await tick();
      await applied;
    }),
  );

  /** Ids of the selected photos that are loaded. */
  const selectedIds = $derived(
    [...selection.selected]
      .map((i) => store.photos[i]?.id)
      .filter((id): id is number => id !== undefined),
  );

  let layout = $state.raw<Layout>();
  let firstVisible = 0;
  const cursor = $derived(
    new LibraryCursor(store, selection, api, persistentStorageOrNull()),
  );
  const culling = $derived(new Culling(api, store));
  const regroup = $derived(
    new Regroup(
      api,
      store,
      selection,
      cursor,
      () => culling,
      (ids) => filters.followExpanded(ids),
    ),
  );
  const series = $derived(
    new SeriesActions(api, store, selection, cursor, () => ({
      flagPhotos: (photos, flag) => culling.flagPhotos(photos, flag),
      record: (step) => {
        // Its Undo button would undo this step instead.
        regroup.dismiss();
        culling.record(step);
      },
      during: (work) => culling.during(work),
    })),
  );
  const menu = $derived(
    new LibraryMenu(api, store, selection, cursor, series, regroup),
  );
  // A refresh can drop decided photos (under a filter on decisions) or
  // reorder series: selection and loupe follow their photos.
  $effect(() => {
    store.onreorder = (before, after) => {
      cursor.remap(before, after);
      if (cursor.inside) void placeAgain(cursor.inside);
    };
    return () => (store.onreorder = null);
  });
  // A decision changes the counts; under a filter on decisions (flags,
  // auto-picked, rating) it also changes which photos match.
  $effect(() =>
    culling.subscribe((decisions) => {
      regroup.dismiss();
      cursor.decided(decisions);
      const byDecision =
        filters.flags.length > 0 || filters.autoPicked || filters.minRating > 0;
      void (byDecision ? store.refresh() : store.refreshFacets());
    }),
  );

  /** Turns every auto-picked photo into a pick, as one undoable step. */
  async function acceptAutoPicks() {
    try {
      const photos = await allPhotos(api, { auto_picked: true });
      await culling.flagPhotos(photos, "pick");
    } catch (e) {
      culling.error = api.ApiError.from(e).message;
    }
  }

  async function toggleStack(seriesId: number, photoId: number) {
    const at = await stacks.toggle(seriesId, photoId);
    if (at !== null) selection.click(at);
  }

  /** Goes to a photo of the series in the loupe that was not in the list:
   * it is further down, or inside the stack, which stays one. */
  async function reveal(photo: api.PhotoSummary) {
    const from = cursor.loupe;
    if (from === null) return;
    const shown = store.photos[from]?.id;
    const place = await stacks.place(photo);
    // Meanwhile the loupe may have been closed, or moved on.
    if (place === null || cursor.loupe === null) return;
    if (store.photos[cursor.loupe]?.id !== shown) return;
    cursor.open(place.index, place.inside);
  }

  /** After a refresh the photo shown from inside a stack can be on top of
   * it, or in another series. */
  async function placeAgain(photo: api.PhotoSummary) {
    const place = await stacks.find(photo.id, photoById).catch(() => null);
    // Meanwhile the loupe may have been closed, or moved on.
    if (place && cursor.inside?.id === photo.id)
      cursor.open(place.index, place.inside);
  }

  /** Changes between the loupe and the compare views, on the same photo. A
   * photo inside a stack is left for the stack, which shows the best one. */
  async function show(
    view: PhotoView,
    photoId: number | undefined,
    pickId: number | undefined,
  ) {
    if (view !== "preview") return series.switchCompare(view, photoId, pickId);
    if (photoId === undefined) return;
    const compared = series.compare;
    try {
      let place = await stacks.find(photoId, photoById);
      const candidate = place?.inside ? photoId : undefined;
      // The stack it was opened from is the pick's.
      if (candidate !== undefined && pickId !== undefined)
        place = (await stacks.find(pickId, photoById)) ?? place;
      // Meanwhile the comparison may have been closed.
      if (series.compare !== compared) return;
      if (place === null) culling.error = t("compare.hidden");
      else series.leaveForLoupe(place.index, pickId, candidate);
    } catch (e) {
      culling.error = api.ApiError.from(e).message;
    }
  }

  async function photoById(id: number): Promise<api.PhotoSummary | null> {
    const page = await api.queryPhotos({ photo_ids: [id], limit: 1 });
    return page.photos[0] ?? null;
  }
  // Only the loupe opened from a comparison leads back to it.
  $effect(() => {
    if (cursor.loupe === null) series.forget();
  });

  /** Exports, once every selected photo is loaded and so known by id. */
  async function openExport() {
    if (await cursor.loadedTargets()) dialog = "export";
    else culling.error = t("library.selectionChanged");
  }

  /** The keys are for a dialog above the library. */
  const inDialog = () =>
    [...document.querySelectorAll("[role=dialog][aria-modal=true]")].some(
      (d) => !d.matches("[data-testid=loupe]"),
    );

  /** Whether keys are for the library: it is hidden while another tab is
   * shown. */
  const active = () => !!section?.offsetParent && !inDialog();

  // Select All from macOS's Edit menu.
  $effect(() =>
    onSelectAll(() => {
      if (!active()) return false;
      // In the loupe only the page's text is kept from being selected.
      if (cursor.loupe === null) void cursor.selectAll();
      return true;
    }),
  );

  function onkeydown(e: KeyboardEvent) {
    if (e.defaultPrevented || !active()) return;
    const used = libraryKey(e, {
      cursor,
      selection,
      culling,
      series,
      regroup,
      layout,
      firstVisible,
      focusSearch: () => searchInput?.focus(),
    });
    if (used) e.preventDefault();
  }

  let section: HTMLElement | undefined = $state();

  $effect(() => {
    // Loading and following events is idempotent, so a shared progress
    // can be followed here too.
    void analysis.load();
    void sidecars.load();
    return followEvents({
      onAppEvent: api.onAppEvent,
      imported: () => void (store.total === 0 ? store.load() : store.refresh()),
      regrouped: () => void store.refresh(),
      progress: [analysis, sidecars],
    });
  });
</script>

<svelte:window {onkeydown} />

<section class="library" aria-label={t("library.label")} bind:this={section}>
  {#if store.error}
    <p class="error-text" role="alert">{store.error}</p>
  {:else if store.facets && store.total === 0 && !filters.active}
    <LibraryEmpty {importing} {hasLibrary} {inFolder} {onimport} {onsetup} />
  {:else if store.facets}
    {#if inFolder}<DarktableNote />{/if}
    <LibraryBar
      {store}
      facets={store.facets}
      {filters}
      {search}
      {selection}
      {culling}
      {series}
      {regroup}
      {sidecars}
      {analysis}
      {selectedIds}
      {inFolder}
      {folder}
      {canClear}
      bind:showFilters
      bind:searchInput
      onexport={() => void openExport()}
      onfinish={() => (dialog = "finish")}
      onclear={() => (dialog = "clear")}
      {onsettings}
    />
    <div class="body">
      {#if showFilters}
        <aside class="filters">
          <FilterPanel
            {filters}
            facets={store.facets}
            onacceptauto={() => void acceptAutoPicks()}
          />
        </aside>
      {/if}
      <div class="grid">
        {#if store.total === 0}
          <div class="no-match">
            <p class="muted" data-testid="no-match">
              {filters.search
                ? t("library.noMatchSearch", { search: filters.search })
                : t("library.noMatch")}
            </p>
            {#if filters.active}
              <button
                onclick={() => filters.clear()}
                data-testid="no-match-clear">{t("library.clearFilters")}</button
              >
            {/if}
          </div>
        {:else}
          <Timeline
            {store}
            {selection}
            onopen={(i) => cursor.open(i)}
            onlayout={(l) => (layout = l)}
            onvisible={(ids, first) => {
              firstVisible = first;
              analysis.visible(ids);
            }}
            stacked={filters.stacked}
            expanded={filters.expanded}
            onstack={(id, photo) => void toggleStack(id, photo)}
            showQuality={filters.sort === "quality_desc"}
            onselectrun={(run, keys) => void cursor.selectRun(run, keys)}
            oncompare={(id) => void series.compareSeries(id)}
            onsplit={(id) => void regroup.split(id)}
            onmenu={(target, at) => void menu.show(target, at)}
          />
        {/if}
        <RegroupNotice
          notice={regroup.notice}
          error={regroup.error}
          working={regroup.working}
          onundo={() => void culling.undo()}
          onclose={() => regroup.dismiss()}
        />
      </div>
    </div>
    {#if tour && store.total > 0 && cursor.loupe === null && !series.compare && !dialog}
      <Tour steps={CULLING_TOUR} onend={() => ontourend?.()} />
    {/if}
    <LibraryDialogs
      bind:open={dialog}
      {store}
      facets={store.facets}
      {filters}
      {selectedIds}
      {inFolder}
      {folder}
      {autoLabel}
      {onnextfolder}
    />
    {#if series.compare && series.compareView === "classic"}
      <ClassicCompare
        ids={series.compare.ranked ?? series.compare.ids}
        activeId={series.compare.activeId ?? series.compare.pickId}
        scores={series.compare.scores}
        {culling}
        onclose={(id) => series.closeCompare(id)}
        onview={(view, id, pickId) => void show(view, id, pickId)}
      />
    {:else if series.compare}
      <Compare
        ids={series.compare.ids}
        pickId={series.compare.pickId}
        activeId={series.compare.activeId}
        scores={series.compare.scores}
        {culling}
        onclose={(id) => series.closeCompare(id)}
        onview={(view, id, pickId) => void show(view, id, pickId)}
      />
    {/if}
    {#if cursor.loupe !== null}
      <Loupe
        {store}
        libraryFolder={sidecars.status?.folder ?? null}
        index={cursor.loupe}
        inside={cursor.inside}
        onnavigate={(i) => {
          cursor.loupe = i;
          selection.click(i);
        }}
        onclose={() => (cursor.loupe = null)}
        onperson={(id) => {
          filters.person = id;
          cursor.loupe = null;
        }}
        onreveal={(photo) => void reveal(photo)}
        compared={series.left?.ids}
        onview={(view) => {
          if (view !== "preview") void series.openCompare(view);
        }}
        onflag={(flag) =>
          void decide(
            { cursor, culling },
            (photos) => culling.flagPhotos(photos, flag),
            cursor.autoAdvance,
          )}
        onrate={(rating) =>
          void decide(
            { cursor, culling },
            (photos) => culling.ratePhotos(photos, rating),
            cursor.autoAdvance,
          )}
        bind:autoAdvance={cursor.autoAdvance}
      />
    {/if}
  {/if}
</section>
{#if menu.open}
  <ContextMenu {...menu.open} onclose={() => menu.close()} />
{/if}

<style>
  .library {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .body {
    flex: 1;
    min-height: 0;
    display: flex;
    gap: 1.2rem;
  }

  .filters {
    width: 15rem;
    flex-shrink: 0;
    overflow-y: auto;
    padding-right: 0.2rem;
  }

  .grid {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }

  .no-match {
    margin-top: 3rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.6rem;
  }
</style>
