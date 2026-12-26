<script lang="ts">
  import { untrack } from "svelte";
  import { t } from "../i18n";
  import * as api from "../api";
  import ContextMenu from "../components/ContextMenu.svelte";
  import { AnalysisProgress } from "./analysis.svelte";
  import { SidecarProgress } from "./sidecars.svelte";
  import { allPhotos } from "./suggestions";
  import AddToProject from "./AddToProject.svelte";
  import DarktableNote from "../session/DarktableNote.svelte";
  import Tour from "../tour/Tour.svelte";
  import { CULLING_TOUR } from "../tour/steps";
  import { Culling, type Step } from "./culling.svelte";
  import FilterPanel from "./FilterPanel.svelte";
  import { Filters, persistentStorageOrNull } from "./filters.svelte";
  import type { Layout } from "./layout";
  import LibraryBar from "./LibraryBar.svelte";
  import LibraryDialogs, { type Dialog } from "./LibraryDialogs.svelte";
  import LibraryEmpty from "./LibraryEmpty.svelte";
  import { LibraryCursor } from "./library-cursor.svelte";
  import { followEvents } from "./library-events";
  import { libraryKey } from "./library-keys";
  import { LibraryMenu } from "./library-menu.svelte";
  import { PhotoOpener } from "./library-open";
  import LibraryOpened from "./LibraryOpened.svelte";
  import LibraryOverview from "./LibraryOverview.svelte";
  import { LibraryOverviews } from "./library-overviews.svelte";
  import { LibraryPlaces, photoById } from "./library-places";
  import { PhotoProjects } from "./library-projects.svelte";
  import { LibrarySearch } from "./library-search.svelte";
  import { LibraryTimeline } from "./library-timeline.svelte";
  import { LibraryViews } from "./library-views.svelte";
  import LibraryViewer from "./LibraryViewer.svelte";
  import NoMatch from "./NoMatch.svelte";
  import { ProjectChoices } from "./project-choices.svelte";
  import { Regroup } from "./regroup.svelte";
  import RegroupNotice from "./RegroupNotice.svelte";
  import { onSelectAll } from "./select-all";
  import { Selection } from "./selection.svelte";
  import { SeriesActions } from "./series-actions.svelte";
  import { SeriesCut } from "./series-cut.svelte";
  import { LibraryStore } from "./store.svelte";
  import Timeline from "./Timeline.svelte";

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
  const views = new LibraryViews(persistentStorageOrNull());
  const sidecars = new SidecarProgress(api);
  let showFilters = $state(true);
  let searchInput = $state<HTMLInputElement>();
  const search = $derived(
    new LibrarySearch(api, store, (text) => t("library.matching", { text })),
  );

  let grid = $state<Timeline>();
  let firstVisible = 0;
  const byId = (id: number) => photoById(api, id);
  const timeline = $derived(
    new LibraryTimeline({
      filters,
      views,
      store,
      selection,
      search,
      photoById: byId,
      firstVisible: () => (grid ? firstVisible : 0),
      scrollTo: (index) => {
        grid?.scrollTo(index);
        return !!grid;
      },
    }),
  );
  // Before the view changes, while the photos on screen are known.
  $effect.pre(() => timeline.follow());
  /** What is loaded is what this view is about. */
  const ready = $derived(timeline.shown?.scope === views.scope);
  const query = $derived(views.query(filters.toQuery()));

  /** Ids of the selected photos that are loaded. */
  const selectedIds = $derived(
    [...selection.selected]
      .map((i) => store.photos[i]?.id)
      .filter((id): id is number => id !== undefined),
  );

  let layout = $state.raw<Layout>();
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
      (ids, before) => filters.followExpanded(ids, before),
      (id) => places.goTo(id),
    ),
  );
  const cut = $derived(
    new SeriesCut(store, selection, cursor, filters, regroup),
  );
  /** Records a step other than a merge or split of series, whose notice
   * would undo it instead. */
  const record = (step: Step) => {
    dismiss();
    culling.record(step);
  };
  /** Takes away what the last change said: something else was done. */
  function dismiss() {
    regroup.dismiss();
    overviews.projects.dismiss();
  }
  const series = $derived(
    new SeriesActions(api, store, selection, cursor, () => ({
      flagPhotos: (photos, flag) => culling.flagPhotos(photos, flag),
      record,
      during: (work) => culling.during(work),
    })),
  );
  const places = $derived(
    new LibraryPlaces(
      store,
      timeline.stacks,
      selection,
      cursor,
      series,
      culling,
      byId,
    ),
  );
  const opener = $derived(
    new PhotoOpener({
      api,
      store,
      filters,
      views,
      timeline,
      selection,
      cursor,
      notice: regroup,
      onScreen: () => !!section?.offsetParent,
    }),
  );
  /** Goes to a photo named on another tab: opens it in the loupe. */
  export function openPhoto(id: number): Promise<void> {
    return opener.open(id);
  }
  const overviews = $derived(
    new LibraryOverviews(
      api,
      views,
      record,
      () => void store.refresh(),
      (step) => culling.undoStep(step),
    ),
  );
  $effect(() => overviews.follow(filters, search));
  $effect(() => overviews.followProject());
  const choices = new ProjectChoices(() => api.projects(), filters);
  // The list of the overview is another one after every change.
  $effect(() => {
    void overviews.projects.list;
    untrack(() => void choices.load());
  });
  const projects = $derived(
    new PhotoProjects(
      api,
      store,
      cursor,
      filters,
      () => (views.current === "projects" ? views.project : null),
      overviews.projects,
      () => ({
        fail: (message) => (culling.error = message),
        during: (work) => culling.during(work),
      }),
    ),
  );
  // One notice at a time: the newest.
  $effect(() => {
    if (regroup.working || regroup.said)
      untrack(() => overviews.projects.dismiss());
  });
  // The dialog lists every project, also from another view.
  $effect(() => {
    if (projects.adding) untrack(() => overviews.loadProjects());
  });
  const menu = $derived(
    new LibraryMenu(
      api,
      store,
      selection,
      cursor,
      series,
      regroup,
      filters,
      projects,
    ),
  );
  // A refresh can drop decided photos (under a filter on decisions) or
  // reorder series: selection and loupe follow their photos.
  $effect(() => {
    store.onreorder = (before, after) => {
      cursor.remap(before, after);
      if (cursor.inside) void places.placeAgain(cursor.inside);
    };
    return () => (store.onreorder = null);
  });
  // A decision changes the counts; under a filter on decisions it also
  // changes which photos match.
  $effect(() =>
    culling.subscribe((decisions) => {
      dismiss();
      cursor.decided(decisions);
      void (filters.byDecision ? store.refresh() : store.refreshFacets());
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
      // Elsewhere only the page's text is kept from being selected.
      if (cursor.loupe === null && views.browsing) void cursor.selectAll();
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
      cut,
      views,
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
      imported: () => {
        void (store.total === 0 ? store.load() : store.refresh());
        overviews.reload();
      },
      regrouped: () => {
        void store.refresh();
        overviews.reload();
      },
      projects: () => {
        overviews.projectsChanged();
        void choices.load();
      },
      progress: [analysis, sidecars],
    });
  });
</script>

<svelte:window {onkeydown} />

<section class="library" aria-label={t("library.label")} bind:this={section}>
  {#if store.error}
    <p class="error-text" role="alert">{store.error}</p>
  {:else if store.facets && store.total === 0 && timeline.shown?.scope === "all" && !filters.active && !timeline.shown.filtered}
    <LibraryEmpty {importing} {hasLibrary} {inFolder} {onimport} {onsetup} />
  {:else if store.facets}
    {#if inFolder}<DarktableNote />{/if}
    <LibraryBar
      {views}
      {store}
      facets={store.facets}
      {filters}
      {search}
      {selection}
      {culling}
      {series}
      {regroup}
      {cut}
      {projects}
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
            projects={choices.list}
            onacceptauto={() => void acceptAutoPicks()}
          />
        </aside>
      {/if}
      <div class="grid">
        <LibraryOpened
          {views}
          {overviews}
          {selectedIds}
          ontakeout={() => void projects.remove()}
        />
        {#if !views.browsing}
          <div class="photos"><LibraryOverview {views} {overviews} /></div>
        {:else if ready && store.total === 0}
          <NoMatch {filters} opened={views.opened} />
        {:else if ready}
          <div class="photos">
            {#key views.scope}
              <Timeline
                bind:this={grid}
                {store}
                {selection}
                grouped={timeline.shown?.grouped}
                onopen={(i) => cursor.open(i)}
                onlayout={(l) => (layout = l)}
                onvisible={(ids, first) => {
                  firstVisible = first;
                  analysis.visible(ids);
                }}
                stacked={filters.stacked}
                expanded={filters.expanded}
                onstack={(id, photo) => void places.toggleStack(id, photo)}
                showQuality={!search.found &&
                  views.sort(filters.sort) === "quality_desc"}
                onselectrun={(run, keys) => void cursor.selectRun(run, keys)}
                oncompare={(id) => void series.compareSeries(id)}
                {cut}
                onmerge={(index) => void regroup.mergeWith(index, "previous")}
                onmenu={(target, at) => void menu.show(target, at)}
              />
            {/key}
          </div>
        {/if}
        <RegroupNotice
          notice={regroup.notice}
          error={regroup.error}
          hint={regroup.hint}
          raised={cursor.loupe !== null}
          working={regroup.working}
          onundo={() => void culling.undo()}
          onclose={() => regroup.dismiss()}
        />
      </div>
    </div>
    {#if projects.adding}
      <AddToProject
        projects={overviews.projects}
        {...projects.adding}
        onclose={() => (projects.adding = null)}
      />
    {/if}
    {#if tour && ready && views.browsing && store.total > 0 && cursor.loupe === null && !series.compare && !dialog}
      <Tour steps={CULLING_TOUR} onend={() => ontourend?.()} />
    {/if}
    <LibraryDialogs
      bind:open={dialog}
      {store}
      facets={store.facets}
      {filters}
      {query}
      {selectedIds}
      {inFolder}
      {folder}
      {autoLabel}
      {onnextfolder}
    />
    <LibraryViewer
      {store}
      {selection}
      {cursor}
      {series}
      {culling}
      {places}
      {filters}
      libraryFolder={sidecars.status?.folder ?? null}
    />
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
    display: flex;
    flex-direction: column;
  }

  .photos {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }
</style>
