import { t } from "../i18n";
import type { ProjectView } from "../api";
import { rangeLabel } from "./calendar-days";

type Named = Pick<ProjectView, "name" | "place" | "first_day" | "last_day">;

/** The days of a project, such as "May 3 – 7, 2026"; empty when none of its
 * photos is dated. */
export function projectDays(project: Named): string {
  const first = project.first_day ?? project.last_day;
  return first === null ? "" : rangeLabel(first, project.last_day ?? first);
}

/** What a project is called without a name of its own: its place and days. */
export function automaticTitle(project: Named): string {
  const days = projectDays(project);
  if (project.place && days)
    return t("projects.titleParts", { place: project.place, days });
  return project.place || days || t("projects.untitled");
}

/** What a project is called, everywhere it is named. */
export const projectTitle = (project: Named): string =>
  project.name?.trim() || automaticTitle(project);

/** Where and when a project is, as far as its title does not say so. */
export function projectSubtitle(project: Named): string {
  if (!project.name?.trim()) return "";
  return [project.place, projectDays(project)].filter(Boolean).join(" · ");
}
