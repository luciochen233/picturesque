import { tick } from "svelte";
import { t } from "../i18n";
import {
  ApiError,
  type PhotoPage,
  type PhotoQuery,
  type PhotoSummary,
} from "../api";
import type { Filters } from "./filters.svelte";
import type { LibraryCursor } from "./library-cursor.svelte";
import { photoById } from "./library-places";
import type { LibraryTimeline } from "./library-timeline.svelte";
import type { LibraryViews } from "./library-views.svelte";
import type { Regroup } from "./regroup.svelte";
import type { Selection } from "./selection.svelte";
import type { Place } from "./stack";
import type { LibraryStore } from "./store.svelte";

/** What opening a photo works with. */
export interface OpenScope {
  api: { queryPhotos(query: PhotoQuery): Promise<PhotoPage> };
  store: LibraryStore;
  filters: Filters;
  views: LibraryViews;
  timeline: LibraryTimeline;
  selection: Selection;
  cursor: LibraryCursor;
  /** The library's notice, which is also above the loupe. */
  notice: Pick<Regroup, "dismiss" | "explain" | "error">;
  /** Whether the library is on screen. */
  onScreen(): boolean;
}

/**
 * Opens a photo named elsewhere in the app in the loupe, wherever it is in
 * the library: in another day or view, inside a stack, or far down. Filters
 * that hide it are cleared, and that is said; another photo is never shown
 * instead.
 */
export class PhotoOpener {
  /** Counts the photos asked for: the last one wins. */
  private asked = 0;

  constructor(private readonly scope: OpenScope) {}

  async open(photoId: number): Promise<void> {
    const { api, notice } = this.scope;
    const asked = ++this.asked;
    const latest = () => asked === this.asked;
    // The library may only just be coming on screen.
    await tick();
    notice.dismiss();
    try {
      const photo = await photoById(api, photoId);
      if (!latest()) return;
      if (photo) await this.show(photo, latest);
      else notice.error = t("compare.missing");
    } catch (e) {
      if (latest()) notice.error = ApiError.from(e).message;
    }
  }

  private async show(photo: PhotoSummary, latest: () => boolean) {
    const { filters, timeline, selection, cursor, notice } = this.scope;
    await this.showView(photo);
    await timeline.settled();
    let { edits } = selection;
    let place = await this.find(photo);
    /** The user went on to something else. */
    const left = () =>
      !latest() || edits !== selection.edits || !this.scope.onScreen();
    if (left()) return;
    const hidden = !place && filters.active;
    if (hidden) {
      filters.clear();
      await timeline.settled();
      ({ edits } = selection);
      place = await this.find(photo);
      if (left()) return;
    }
    if (!place) {
      notice.error = t("compare.broken");
      return;
    }
    cursor.open(place.index, place.inside);
    // About the photo now in the loupe: it goes away with it.
    if (hidden) notice.explain(t("insights.photo.filtersCleared"));
  }

  /** Changes to a view that has the photo, if this one does not: the day it
   * was taken in the calendar, else all photos. */
  private async showView({ id, day }: PhotoSummary): Promise<void> {
    const { api, views } = this.scope;
    if (views.current === "calendar") {
      if (day === null) views.show("photos");
      else if (views.day !== day) views.openDay(day);
    } else if (views.current === "projects") {
      const only = { ...views.query({}), photo_ids: [id], limit: 1 };
      const inProject =
        views.opened && (await api.queryPhotos(only)).photos.length > 0;
      if (!inProject) views.show("photos");
    }
  }

  /** Where the photo is; `null` when the filters or the search hide it. */
  private async find(photo: PhotoSummary): Promise<Place | null> {
    const { store, timeline } = this.scope;
    const matching = await store.matching([photo.id]);
    return matching.has(photo.id) ? timeline.stacks.place(photo) : null;
  }
}
