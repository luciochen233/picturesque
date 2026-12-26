import { t } from "../i18n";
import type { SeriesView } from "../api";
import type { OpenMenu } from "../components/menu";
import { runAt } from "./groups";
import type { LibraryCursor } from "./library-cursor.svelte";
import type { PhotoProjects } from "./library-projects.svelte";
import type { Regroup } from "./regroup.svelte";
import type { Selection } from "./selection.svelte";
import type { SeriesActions } from "./series-actions.svelte";
import { seriesMenu, type MenuActions, type MenuTarget } from "./series-menu";

/** The timeline's context menu. */
export class LibraryMenu {
  /** The menu on screen. */
  open = $state.raw<OpenMenu | null>(null);

  constructor(
    private readonly api: { photoSeries(id: number): Promise<SeriesView> },
    private readonly list: MenuActions["list"],
    private readonly selection: Selection,
    private readonly cursor: LibraryCursor,
    private readonly series: SeriesActions,
    private readonly regroup: Regroup,
    private readonly stacks: MenuActions["stacks"],
    private readonly projects: PhotoProjects,
  ) {}

  close(): void {
    this.open = null;
  }

  /** Opens the menu of a photo or series at a point of the window. What is
   * outside the selection is selected first, so that it is clear what the
   * menu is about; a photo becomes the current one. */
  async show(target: MenuTarget, at: { x: number; y: number }): Promise<void> {
    const { list, selection, cursor, regroup } = this;
    const { index, header } = target;
    const run = header ? runAt(list.runs ?? null, index) : undefined;
    const last = run ? run.start + run.group.count - 1 : index;
    const inside = selection.hasRange(index, last);
    if (!inside && run) void cursor.selectRun(run);
    else if (!inside) selection.click(index);
    else if (!header) selection.focus = index;

    const actions = this.actions(inside && regroup.mergeable);
    const items = seriesMenu(target, actions);
    if (items.length === 0) return;
    const menu = { ...at, label: t("group.menu.label"), items };
    this.open = menu;
    // Only the backend knows whether a split left a single photo alone.
    const photo = list.photos[index];
    if (!photo || photo.series_id !== null) return;
    const { edited } = await this.api
      .photoSeries(photo.id)
      .catch(() => ({ edited: false }));
    if (edited && this.open === menu)
      this.open = { ...menu, items: seriesMenu(target, actions, true) };
  }

  private actions(mergesSelection: boolean): MenuActions {
    const { list, cursor, series, regroup, stacks, projects } = this;
    return {
      list,
      stacks,
      mergesSelection,
      neighbour: (index, side) => regroup.neighbour(index, side),
      mergeSelected: () => void regroup.mergeSelected(),
      mergeWith: (index, side) => void regroup.mergeWith(index, side),
      compare: (id, from) => void series.compareSeries(id, from),
      preview: (index) => cursor.open(index),
      split: (id) => void regroup.split(id),
      chooseBest: (id) => void series.makeBest(id),
      reset: (id) => void regroup.reset(id),
      addToProject: (header) => void projects.add(header),
      removeFromProject: projects.opened()
        ? (header) => void projects.remove(header)
        : undefined,
    };
  }
}
