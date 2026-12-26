<script lang="ts">
  import ClassicCompare from "./ClassicCompare.svelte";
  import Compare from "./Compare.svelte";
  import type { Culling } from "./culling.svelte";
  import type { Filters } from "./filters.svelte";
  import type { LibraryCursor } from "./library-cursor.svelte";
  import { decide } from "./library-keys";
  import type { LibraryPlaces } from "./library-places";
  import Loupe from "./Loupe.svelte";
  import type { Selection } from "./selection.svelte";
  import type { SeriesActions } from "./series-actions.svelte";
  import type { LibraryStore } from "./store.svelte";

  /** What covers the library: a comparison, or a photo in the loupe. */
  interface Props {
    store: LibraryStore;
    selection: Selection;
    cursor: LibraryCursor;
    series: SeriesActions;
    culling: Culling;
    places: LibraryPlaces;
    filters: Filters;
    /** Where the library's files are, to name them in the loupe. */
    libraryFolder: string | null;
  }

  let {
    store,
    selection,
    cursor,
    series,
    culling,
    places,
    filters,
    libraryFolder,
  }: Props = $props();
</script>

{#if series.compare && series.compareView === "classic"}
  <ClassicCompare
    ids={series.compare.ranked ?? series.compare.ids}
    activeId={series.compare.activeId ?? series.compare.pickId}
    scores={series.compare.scores}
    {culling}
    onclose={(id) => series.closeCompare(id)}
    onview={(view, id, pickId) => void places.show(view, id, pickId)}
  />
{:else if series.compare}
  <Compare
    ids={series.compare.ids}
    pickId={series.compare.pickId}
    activeId={series.compare.activeId}
    scores={series.compare.scores}
    {culling}
    onclose={(id) => series.closeCompare(id)}
    onview={(view, id, pickId) => void places.show(view, id, pickId)}
  />
{/if}
{#if cursor.loupe !== null}
  <Loupe
    {store}
    {libraryFolder}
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
    onreveal={(photo) => void places.reveal(photo)}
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
