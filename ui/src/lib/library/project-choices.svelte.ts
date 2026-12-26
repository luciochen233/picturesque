import type { ProjectView } from "../api";
import type { Filters } from "./filters.svelte";
import { projectTitle } from "./project-title";

/** The projects to filter by: all of them, whatever else is filtered. */
export class ProjectChoices {
  /** Newest first. */
  list = $state.raw<ProjectView[]>([]);
  private request = 0;

  constructor(
    private readonly projects: () => Promise<ProjectView[]>,
    private readonly filters: Pick<Filters, "project">,
  ) {}

  /** Loads the projects, at the start and whenever they changed; the latest
   * call wins. The project filtered by keeps its name up to date, and is
   * not filtered by any more when it is gone. */
  async load(): Promise<void> {
    const request = ++this.request;
    let list: ProjectView[];
    try {
      list = await this.projects();
    } catch {
      // The known ones stay; the Projects view says what is wrong.
      return;
    }
    if (request !== this.request) return;
    this.list = list;
    const { project } = this.filters;
    if (project === null || project === "none") return;
    const now = list.find((p) => p.id === project.id);
    const title = now && projectTitle(now);
    if (title === project.title) return;
    this.filters.project = title ? { id: project.id, title } : null;
  }
}
