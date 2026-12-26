<script lang="ts">
  import DayBar from "./DayBar.svelte";
  import type { LibraryOverviews } from "./library-overviews.svelte";
  import type { LibraryViews } from "./library-views.svelte";
  import ProjectBar from "./ProjectBar.svelte";

  /** The bar above the photos of an opened day or project; nothing in the
   * other views. */
  interface Props {
    views: LibraryViews;
    overviews: LibraryOverviews;
    selectedIds: number[];
    /** Takes the selected photos (and what they stand for) out of the
     * opened project. */
    ontakeout: () => void;
  }

  let { views, overviews, selectedIds, ontakeout }: Props = $props();

  const shared = $derived({
    sections: views.sections,
    onsections: (on: boolean) => views.setSections(on),
    onback: () => void views.back(),
  });
</script>

{#if views.current === "calendar" && views.day !== null}
  <DayBar
    calendar={overviews.calendar}
    day={views.day}
    onopen={(day) => views.openDay(day)}
    {...shared}
  />
{:else if views.current === "projects" && views.project}
  <ProjectBar
    projects={overviews.projects}
    project={views.project}
    {selectedIds}
    {ontakeout}
    {...shared}
  />
{/if}
