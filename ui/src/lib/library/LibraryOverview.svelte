<script lang="ts">
  import CalendarView from "./CalendarView.svelte";
  import type { LibraryOverviews } from "./library-overviews.svelte";
  import type { LibraryViews } from "./library-views.svelte";
  import ProjectsView from "./ProjectsView.svelte";

  /** What the calendar and the projects show before a day or a project is
   * opened. */
  interface Props {
    views: LibraryViews;
    overviews: LibraryOverviews;
  }

  let { views, overviews }: Props = $props();
</script>

{#if views.current === "calendar"}
  <CalendarView
    calendar={overviews.calendar}
    at={views.lastDay}
    onopen={(day) => views.openDay(day)}
  />
{:else}
  <ProjectsView
    projects={overviews.projects}
    onopen={(project) => views.openProject(project)}
  />
{/if}
