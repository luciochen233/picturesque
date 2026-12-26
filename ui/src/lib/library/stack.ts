import type { PhotoSummary } from "../api";
import { runOf, type GroupRun } from "./groups";
import type { Section } from "./layout";

/** The stack button of a tile. */
export interface Stack {
  /** Photos behind the tile that match the filters, the shown one
   * included. */
  count: number;
  /** Photos that would be there without filters. */
  of: number;
  /** All photos of the series, which expanding shows. */
  total: number;
  expanded: boolean;
}

/**
 * The stack button of a photo while series are stacked: on every stack of
 * two photos or more, and in an expanded series on the photo that would
 * stand for it: the best of those that match the filters. A series with
 * several leaves has one stack per leaf, so each counts its own photos only.
 */
export function stackOf(
  photo: PhotoSummary,
  stacked: boolean,
  expandedSeries: ReadonlySet<number>,
): Stack | null {
  const { series_id, series_size: total, leaf_size: of } = photo;
  const { stack_size: count } = photo;
  if (!stacked || series_id === null || count < 2) return null;
  return { count, of, total, expanded: expandedSeries.has(series_id) };
}

/** Whether a photo in the timeline stands for its whole series: series are
 * stacked, and the user did not expand this one. */
export function isStacked(
  photo: PhotoSummary,
  { stacked, expanded }: Pick<StackView, "stacked" | "expanded">,
): boolean {
  const { series_id } = photo;
  return stacked && series_id !== null && !expanded.has(series_id);
}

/** The timeline as stacking uses it (the library store). */
export interface StackList {
  readonly photos: PhotoSummary[];
  readonly total: number;
  readonly runs?: readonly GroupRun[] | null;
  readonly sections?: readonly Section[];
  ensureLoaded(index: number): Promise<void>;
}

/** Which series are shown in full (the filters). */
export interface StackView {
  readonly stacked: boolean;
  /** The series shown in full while the others are stacked. */
  readonly expanded: ReadonlySet<number>;
  toggleExpanded(seriesId: number): void;
}

/** Where a photo is in the timeline. */
export interface Place {
  index: number;
  /** The photo, when it is inside the stack at `index` and not on top. */
  inside: PhotoSummary | null;
}

/** Expands and stacks series, and finds photos, also inside a stack. Only
 * the user expands a series: finding a photo leaves the stacks alone. */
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

  /** `place` for a photo known by its id: `load` gets it when it is not in
   * the timeline. */
  async find(
    photoId: number,
    load: (photoId: number) => Promise<PhotoSummary | null>,
  ): Promise<Place | null> {
    const index = this.at((p) => p.id === photoId);
    if (index !== null) return { index, inside: null };
    const photo = await load(photoId);
    return photo && this.place(photo);
  }

  /** Where a photo is, after loading the timeline that far; `null` when
   * the filters hide it and its stack. */
  async place(photo: PhotoSummary): Promise<Place | null> {
    const known = this.shown(photo);
    if (known) return known;
    await this.list.ensureLoaded(this.endFor(photo) - 1);
    return this.shown(photo);
  }

  /** Where the part of the timeline ends that can have the photo: its
   * series, else its day, else everything. */
  private endFor(photo: PhotoSummary): number {
    const run = runOf(this.list.runs ?? null, photo.series_id);
    if (run) return run.start + run.group.count;
    const day = this.list.sections?.find((s) => s.day === photo.day);
    return day ? day.start + day.count : this.list.total;
  }

  /** The place of a photo among those loaded. */
  private shown(photo: PhotoSummary): Place | null {
    const index = this.at((p) => p.id === photo.id);
    if (index !== null) return { index, inside: null };
    if (!isStacked(photo, this.view)) return null;
    const stack = this.at((p) => p.leaf_id === photo.leaf_id);
    return stack === null ? null : { index: stack, inside: photo };
  }

  private at(found: (photo: PhotoSummary) => boolean): number | null {
    const index = this.list.photos.findIndex(found);
    return index < 0 ? null : index;
  }
}
