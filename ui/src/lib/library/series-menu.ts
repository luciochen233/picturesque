import { t } from "../i18n";
import type { PhotoSummary } from "../api";
import type { MenuItem } from "../components/menu";
import { runAt, type GroupRun } from "./groups";
import { cutProblem } from "./series-cut.svelte";
import type { StackView } from "./stack";

/** What was right-clicked: a photo, or the header of the series whose
 * first photo is at `index`. */
export interface MenuTarget {
  index: number;
  header: boolean;
}

/** What the menu needs to know, and what its entries do. */
export interface MenuActions {
  list: {
    readonly photos: PhotoSummary[];
    readonly runs?: readonly GroupRun[] | null;
  };
  /** Which series are stacked. */
  stacks: Pick<StackView, "stacked" | "expanded">;
  /** Whether the target is one of several series being selected. */
  mergesSelection: boolean;
  neighbour(index: number, side: "previous" | "next"): GroupRun | undefined;
  mergeSelected(): void;
  mergeWith(index: number, side: "previous" | "next"): void;
  /** Compares the series, starting with the photo clicked on, if any. */
  compare(photoId: number, from?: number): void;
  preview(index: number): void;
  /** Splits the photo's series right before it. */
  split(photoId: number): void;
  chooseBest(photoId: number): void;
  reset(photoId: number): void;
  /** Puts the photos into a project; `header`: their whole series. */
  addToProject(header: boolean): void;
  /** Takes them out of the opened project, when one is. */
  removeFromProject?: (header: boolean) => void;
}

/** The entries that apply to a right-clicked photo or series header.
 * `leftAlone`: a split by hand left the photo in no series. */
export function seriesMenu(
  { index, header }: MenuTarget,
  actions: MenuActions,
  leftAlone = false,
): MenuItem[] {
  const photo = actions.list.photos[index];
  if (!photo) return [];
  const group = runAt(actions.list.runs ?? null, index)?.group;
  const inSeries = photo.series_id !== null && photo.series_size > 1;
  const items: MenuItem[] = [];

  if (actions.mergesSelection)
    items.push({
      id: "merge-selected",
      label: t("group.menu.mergeSelected"),
      icon: "link",
      key: "M",
      run: () => actions.mergeSelected(),
    });
  if (inSeries)
    items.push({
      id: "compare",
      label: t("group.menu.compare"),
      icon: "squares-2x2",
      key: "C",
      separated: true,
      run: () => actions.compare(photo.id, header ? undefined : photo.id),
    });
  items.push({
    id: "preview",
    label: t("group.menu.preview"),
    icon: "magnifying-glass-plus",
    key: t("help.key.space"),
    separated: !inSeries,
    run: () => actions.preview(index),
  });
  if (inSeries && !header && !photo.best_in_series)
    items.push({
      id: "best",
      label: t("group.menu.best"),
      icon: "star",
      key: "B",
      run: () => actions.chooseBest(photo.id),
    });

  const { removeFromProject } = actions;
  items.push({
    id: "add-to-project",
    label: t("group.menu.addToProject"),
    icon: "folder-plus",
    separated: true,
    run: () => actions.addToProject(header),
  });
  if (removeFromProject)
    items.push({
      id: "remove-from-project",
      label: t("group.menu.removeFromProject"),
      icon: "x-mark",
      run: () => removeFromProject(header),
    });

  // What changes the series, below a line.
  const changes: MenuItem[] = [];
  if (!header && cutProblem(photo, actions.stacks) === null)
    changes.push({
      id: "split-before",
      label: t("group.menu.splitBefore"),
      icon: "scissors",
      key: "S",
      run: () => actions.split(photo.id),
    });
  if (actions.neighbour(index, "previous"))
    changes.push({
      id: "merge-previous",
      label: t("group.menu.mergePrevious"),
      icon: "link",
      run: () => actions.mergeWith(index, "previous"),
    });
  if (actions.neighbour(index, "next"))
    changes.push({
      id: "merge-next",
      label: t("group.menu.mergeNext"),
      icon: "link",
      run: () => actions.mergeWith(index, "next"),
    });
  if (inSeries ? group?.edited : leftAlone)
    changes.push({
      id: "reset",
      label: t("group.menu.reset"),
      icon: "arrow-uturn-left",
      separated: true,
      run: () => actions.reset(photo.id),
    });
  if (changes[0]) changes[0].separated = true;
  return [...items, ...changes];
}
