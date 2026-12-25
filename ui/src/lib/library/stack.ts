import type { PhotoSummary } from "../api";
import { runOf, type GroupRun } from "./groups";

/** The stack button of a tile. */
export interface Stack {
  /** Photos behind the tile, the shown one included. */
  count: number;
  /** All photos of the series, which expanding shows. */
  total: number;
  expanded: boolean;
}

/**
 * The stack button of a photo while series are stacked: on every stack of
 * two photos or more, and on the best photo of an expanded series. A
 * series with several leaves has one stack per leaf, so each counts its
 * own photos only.
 */
export function stackOf(
  photo: PhotoSummary,
  stacked: boolean,
  expandedSeries: ReadonlySet<number>,
): Stack | null {
  const { series_id, series_size: total, leaf_size: count } = photo;
  if (!stacked || series_id === null || total < 2) return null;
  const expanded = expandedSeries.has(series_id);
  const shown = expanded ? photo.best_in_series : count > 1;
  return shown ? { count, total, expanded } : null;
}

/** The timeline as stacking uses it (the library store). */
export interface StackList {
  readonly photos: PhotoSummary[];
  readonly total: number;
  readonly runs?: readonly GroupRun[] | null;
  ensureLoaded(index: number): Promise<void>;
}

/** Which series are shown in full (the filters). */
export interface StackView {
  readonly stacked: boolean;
  toggleExpanded(seriesId: number): void;
  expand(seriesIds: readonly number[]): void;
}

/** Expands and stacks series, and finds photos hidden in a stack. */
export class Stacks {
  constructor(
    private readonly view: StackView,
    private readonly list: StackList,
    /** Resolves when the timeline shows what the filters say. */
    private readonly applied: () => Promise<void>,
  ) {}

  /** Shows all photos of a stacked series, or stacks them again. Returns
   * where the photo the button was on, or its stack, is then. */
  async toggle(seriesId: number, photoId: number): Promise<number | null> {
    this.view.toggleExpanded(seriesId);
    await this.applied();
    return (
      this.at((p) => p.id === photoId) ??
      this.at((p) => p.series_id === seriesId)
    );
  }

  /** `reveal` for a photo known by its id: `load` gets it when it is not in
   * the timeline. */
  async find(
    photoId: number,
    load: (photoId: number) => Promise<PhotoSummary | null>,
  ): Promise<number | null> {
    const known = this.at((p) => p.id === photoId);
    if (known !== null) return known;
    const photo = await load(photoId);
    return photo && this.reveal(photo);
  }

  /** Where a photo of a series is in the timeline, after expanding the
   * series when it is stacked and loading it when it is further down;
   * `null` when the filters hide it. */
  async reveal(photo: PhotoSummary): Promise<number | null> {
    const isIt = (p: PhotoSummary) => p.id === photo.id;
    const known = this.at(isIt);
    if (known !== null) return known;
    if (this.view.stacked && photo.series_id !== null) {
      this.view.expand([photo.series_id]);
      await this.applied();
    }
    const run = runOf(this.list.runs ?? null, photo.series_id);
    // Without series in the timeline it can be anywhere.
    const last = run ? run.start + run.group.count : this.list.total;
    await this.list.ensureLoaded(last - 1);
    return this.at(isIt);
  }

  private at(found: (photo: PhotoSummary) => boolean): number | null {
    const index = this.list.photos.findIndex(found);
    return index < 0 ? null : index;
  }
}
