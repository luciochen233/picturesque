import { untrack } from "svelte";
import type { PhotoQuery, ProjectView } from "../api";
import { Calendar, type CalendarApi } from "./calendar.svelte";
import type { Step } from "./culling.svelte";
import type { Filters } from "./filters.svelte";
import type { LibrarySearch } from "./library-search.svelte";
import type { LibraryViews } from "./library-views.svelte";
import { Projects, type ProjectsApi } from "./projects.svelte";

/** Backend calls needed here (injectable for tests). */
export type OverviewApi = CalendarApi & ProjectsApi;

/** What the calendar and the projects are about: the filters (and the
 * search results), whatever the timeline's order and stacks. */
export function overviewQuery(
  filters: PhotoQuery,
  found: number[] | null,
): PhotoQuery {
  const query = { ...filters };
  delete query.sort;
  delete query.collapse_series;
  delete query.expanded_series;
  if (found) query.photo_ids = found;
  return query;
}

/**
 * The calendar and the projects of the library: loaded when they are looked
 * at, and again when the filters or the photos change. Keeps the opened
 * project what it is now, and leaves it when it is gone.
 */
export class LibraryOverviews {
  readonly calendar: Calendar;
  readonly projects: Projects;
  private query: PhotoQuery = {};
  /** What was loaded last, to load only what changed. */
  private loaded: string | null = null;

  constructor(
    api: OverviewApi,
    private readonly views: LibraryViews,
    /** Records a change of a project for undo. */
    record: (step: Step) => void,
    /** Shows the photos again: those of a project changed. */
    private readonly refresh: () => void,
    /** Undoes exactly this step, for the Undo button of a notice. */
    undoStep: ((step: Step) => Promise<void>) | null = null,
  ) {
    this.calendar = new Calendar(api);
    this.projects = new Projects(
      api,
      record,
      (project) => this.projectChanged(project),
      undoStep,
      () => this.projectGone(),
    );
  }

  /** Loads what is looked at, when that or the filters changed. For an
   * effect. */
  follow(filters: Filters, search: LibrarySearch): void {
    // The results are on their way.
    if (search.searching) return;
    this.query = overviewQuery(filters.toQuery(), search.found);
    const { current, opened } = this.views;
    const now = JSON.stringify([current, opened, this.query]);
    if (now === this.loaded) return;
    this.loaded = now;
    untrack(() => this.reload());
  }

  /** Loads what is looked at again: the photos or series changed. */
  reload(): void {
    const { current } = this.views;
    if (current === "calendar") void this.calendar.load(this.query);
    if (current === "projects") this.loadProjects();
  }

  /** Loads the projects, also for a dialog above another view. */
  loadProjects(): void {
    void this.projects.load(this.query);
  }

  /** Projects changed, here or in the background. */
  projectsChanged(): void {
    if (this.projects.list !== null) this.loadProjects();
    if (this.openProject() || this.byProject) this.refresh();
  }

  /** A project was deleted: its photos may be in none now. */
  projectGone(): void {
    if (this.byProject) this.refresh();
  }

  /** Whether the filters ask for the photos of a project, or in none. */
  private get byProject(): boolean {
    return !!this.query.projects || !!this.query.no_project;
  }

  /** The opened project as the list has it now; back to all projects when
   * it is gone. For an effect. */
  followProject(): void {
    const { list } = this.projects;
    untrack(() => {
      const open = this.openProject();
      if (!list || !open) return;
      const now = list.find((p) => p.id === open.id) ?? null;
      this.views.project = now;
    });
  }

  /** The photos of a project changed. */
  projectChanged(project: ProjectView): void {
    const open = this.openProject()?.id === project.id;
    if (open) this.views.project = project;
    if (open || this.byProject) this.refresh();
  }

  private openProject(): ProjectView | null {
    const { current, project } = this.views;
    return current === "projects" ? project : null;
  }
}
