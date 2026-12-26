import type { PhotoQuery, PhotoSort, ProjectView } from "../api";

/** The ways to browse the library. */
export type LibraryViewName = "photos" | "series" | "calendar" | "projects";

export const LIBRARY_VIEWS: readonly LibraryViewName[] = [
  "photos",
  "series",
  "calendar",
  "projects",
];

/** The view used last, kept across runs and folders. */
const VIEW_KEY = "picturesque.library.view";
/** Whether an opened day or project shows its series apart. */
const SECTIONS_KEY = "picturesque.library.sections";

/** Whether an order follows the time the photos were taken. */
export function isCaptureSort(sort: PhotoSort): boolean {
  return sort === "captured_desc" || sort === "captured_asc";
}

type Remembered = Pick<Storage, "getItem" | "setItem">;

/**
 * Which view the library shows, and the day or project opened in it.
 *
 * Photos and Series show the timeline of all photos: in one even grid, or
 * with every series in a section of its own. Calendar and Projects show an
 * overview first; opening a day or a project shows the timeline of its
 * photos, with everything that works there.
 */
export class LibraryViews {
  current = $state<LibraryViewName>("photos");
  /** The day opened from the calendar, `YYYY-MM-DD`. */
  day = $state<string | null>(null);
  /** The day opened last, where the calendar starts again. */
  lastDay = $state<string | null>(null);
  /** The project opened from the projects. */
  project = $state.raw<ProjectView | null>(null);
  /** In an opened day or project: series in sections of their own. */
  sections = $state(true);

  constructor(private readonly remembered: Remembered | null = null) {
    try {
      const view = remembered?.getItem(VIEW_KEY);
      const known = LIBRARY_VIEWS.find((v) => v === view);
      if (known) this.current = known;
      this.sections = remembered?.getItem(SECTIONS_KEY) !== "false";
    } catch {
      // Unreadable: the default view.
    }
  }

  /** Changes the view. Choosing Calendar or Projects while a day or a
   * project is open there goes back to its overview. */
  show(view: LibraryViewName): void {
    if (view === this.current) this.back();
    this.current = view;
    this.save();
  }

  /** Shows the photos of a day in the calendar. */
  openDay(day: string): void {
    this.current = "calendar";
    this.day = this.lastDay = day;
    this.save();
  }

  /** Shows the photos of a project. */
  openProject(project: ProjectView): void {
    this.current = "projects";
    this.project = project;
    this.save();
  }

  /** Leaves the opened day or project for the overview; false when none is
   * open. */
  back(): boolean {
    const open = this.opened;
    if (this.current === "calendar") this.day = null;
    if (this.current === "projects") this.project = null;
    return open;
  }

  setSections(on: boolean): void {
    this.sections = on;
    this.save();
  }

  /** Whether a day or a project is open. */
  get opened(): boolean {
    if (this.current === "calendar") return this.day !== null;
    return this.current === "projects" && this.project !== null;
  }

  /** Whether the timeline is on screen, rather than an overview. */
  get browsing(): boolean {
    return (
      this.current === "photos" || this.current === "series" || this.opened
    );
  }

  /** Which photos the timeline is about: all of them, or those of the opened
   * day or project. */
  get scope(): string {
    if (!this.opened) return "all";
    return this.current === "calendar"
      ? `day ${this.day}`
      : `project ${this.project?.id}`;
  }

  /** Whether the timeline shows every series in a section of its own. */
  get grouped(): boolean {
    if (this.current === "photos") return false;
    return this.current === "series" || this.sections;
  }

  /** The order the timeline has here, for the one chosen: series shown apart
   * are always in capture order. The choice itself stays, for the views that
   * can show it. */
  sort(chosen: PhotoSort): PhotoSort {
    if (!this.grouped || chosen === "captured_asc") return chosen;
    return "captured_desc";
  }

  /** The filters' query, for what this view shows: only the opened day or
   * project; in capture order where series are shown apart, and with every
   * photo at its own time where they are not. */
  query(filters: PhotoQuery): PhotoQuery {
    const q = { ...filters };
    if (this.current === "calendar" && this.day !== null)
      q.from = q.to = this.day;
    if (this.current === "projects" && this.project) {
      const { id } = this.project;
      // Also those of the project filtered by, as all filters combine.
      const others = filters.projects?.filter((other) => other !== id) ?? [];
      q.projects = [id, ...others];
    }
    const sort = this.sort(q.sort ?? "captured_desc");
    if (sort === "captured_desc") delete q.sort;
    if (!this.grouped && isCaptureSort(sort)) q.flat = true;
    return q;
  }

  private save(): void {
    try {
      this.remembered?.setItem(VIEW_KEY, this.current);
      this.remembered?.setItem(SECTIONS_KEY, String(this.sections));
    } catch {
      // The view is then forgotten when the app closes.
    }
  }
}
