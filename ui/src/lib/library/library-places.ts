import { t } from "../i18n";
import { ApiError, type PhotoPage, type PhotoQuery } from "../api";
import type { PhotoSummary } from "../api";
import type { Culling } from "./culling.svelte";
import type { LibraryCursor } from "./library-cursor.svelte";
import type { Selection } from "./selection.svelte";
import type { SeriesActions } from "./series-actions.svelte";
import type { Stacks } from "./stack";
import type { LibraryStore } from "./store.svelte";
import type { PhotoView } from "./view-switch";

/** Gets a photo by its id, also one that is not in the timeline. */
export async function photoById(
  api: { queryPhotos(query: PhotoQuery): Promise<PhotoPage> },
  id: number,
): Promise<PhotoSummary | null> {
  const page = await api.queryPhotos({ photo_ids: [id], limit: 1 });
  return page.photos[0] ?? null;
}

/**
 * Goes to photos by what they are rather than where: their place changes
 * with every refresh, and can be inside a stack. The stacks stay as they
 * are.
 */
export class LibraryPlaces {
  constructor(
    private readonly store: LibraryStore,
    private readonly stacks: Stacks,
    private readonly selection: Selection,
    private readonly cursor: LibraryCursor,
    private readonly series: SeriesActions,
    private readonly culling: Culling,
    private readonly photoById: (id: number) => Promise<PhotoSummary | null>,
  ) {}

  /** The stack button of a series was pressed, on photo `photoId`. */
  async toggleStack(seriesId: number, photoId: number): Promise<void> {
    const at = await this.stacks.toggle(seriesId, photoId);
    if (at !== null) this.selection.click(at);
  }

  /** Makes a photo the current one again, or the stack it is in now, after
   * series changed. */
  async goTo(photoId: number): Promise<void> {
    const { selection, cursor } = this;
    const { edits } = selection;
    const place = await this.find(photoId);
    // Meanwhile the user moved on.
    if (!place || edits !== selection.edits) return;
    if (cursor.loupe !== null) cursor.open(place.index, place.inside);
    else if (selection.focus !== place.index) selection.click(place.index);
  }

  /** Goes to a photo of the series in the loupe that was not in the list:
   * it is further down, or inside the stack, which stays one. */
  async reveal(photo: PhotoSummary): Promise<void> {
    const { cursor, store } = this;
    const from = cursor.loupe;
    if (from === null) return;
    const shown = store.photos[from]?.id;
    const place = await this.stacks.place(photo);
    // Meanwhile the loupe may have been closed, or moved on.
    if (place === null || cursor.loupe === null) return;
    if (store.photos[cursor.loupe]?.id !== shown) return;
    cursor.open(place.index, place.inside);
  }

  /** After a refresh the photo shown from inside a stack can be on top of
   * it, or in another series. */
  async placeAgain(photo: PhotoSummary): Promise<void> {
    const place = await this.find(photo.id);
    // Meanwhile the loupe may have been closed, or moved on.
    if (place && this.cursor.inside?.id === photo.id)
      this.cursor.open(place.index, place.inside);
  }

  /** Changes between the loupe and the compare views, on the same photo. A
   * photo inside a stack is left for the stack, which shows the best one. */
  async show(
    view: PhotoView,
    photoId: number | undefined,
    pickId: number | undefined,
  ): Promise<void> {
    const { series, stacks, culling } = this;
    if (view !== "preview") return series.switchCompare(view, photoId, pickId);
    if (photoId === undefined) return;
    const compared = series.compare;
    try {
      let place = await stacks.find(photoId, this.photoById);
      const candidate = place?.inside ? photoId : undefined;
      // The stack it was opened from is the pick's.
      if (candidate !== undefined && pickId !== undefined)
        place = (await stacks.find(pickId, this.photoById)) ?? place;
      // Meanwhile the comparison may have been closed.
      if (series.compare !== compared) return;
      if (place === null) culling.error = t("compare.hidden");
      else series.leaveForLoupe(place.index, pickId, candidate);
    } catch (e) {
      culling.error = ApiError.from(e).message;
    }
  }

  private find(photoId: number) {
    return this.stacks.find(photoId, this.photoById).catch(() => null);
  }
}
