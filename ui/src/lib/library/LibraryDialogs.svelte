<script module lang="ts">
  /** A dialog opened from the library's bar. */
  export type Dialog = "export" | "finish" | "clear";
</script>

<script lang="ts">
  import type { ColorLabel, PhotoFacets, PhotoQuery } from "../api";
  import ClearDialog from "../session/ClearDialog.svelte";
  import FinishDialog from "../session/FinishDialog.svelte";
  import ExportDialog from "./ExportDialog.svelte";
  import type { Filters } from "./filters.svelte";
  import type { LibraryStore } from "./store.svelte";

  interface Props {
    open: Dialog | null;
    store: LibraryStore;
    /** The loaded counts (the store's facets, once loaded). */
    facets: PhotoFacets;
    filters: Filters;
    /** The photos on screen. */
    query: PhotoQuery;
    selectedIds: number[];
    inFolder: boolean;
    folder: string | null;
    autoLabel: ColorLabel | null;
    /** Opens the folder menu, to go on with the next folder. */
    onnextfolder?: () => void;
  }

  let {
    open = $bindable(),
    store,
    facets,
    filters,
    query,
    selectedIds,
    inFolder,
    folder,
    autoLabel,
    onnextfolder,
  }: Props = $props();

  const close = () => (open = null);
  const flagged = (flag: string) =>
    facets.flags.find((f) => f.flag === flag)?.count ?? 0;
</script>

{#if open === "clear" && folder}
  <ClearDialog
    {folder}
    onclose={close}
    oncleared={() => void store.refresh()}
  />
{:else if open === "finish"}
  <FinishDialog
    {autoLabel}
    onclose={close}
    onexport={() => (open = "export")}
    {onnextfolder}
  />
{:else if open === "export"}
  <ExportDialog
    view={filters.search ? { photo_ids: store.photos.map((p) => p.id) } : query}
    viewCount={store.total}
    selected={selectedIds}
    picks={flagged("pick")}
    autoPicked={facets.auto_picked}
    notRejected={flagged("pick") + flagged("unflagged")}
    {inFolder}
    onclose={close}
  />
{/if}
