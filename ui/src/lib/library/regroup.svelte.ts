import { tick } from "svelte";
import { t } from "../i18n";
import {
  ApiError,
  type PhotoPage,
  type PhotoQuery,
  type PhotoSummary,
  type RegroupedSeries,
  type RegroupResult,
  type SeriesAssignment,
} from "../api";
import type { Step } from "./culling.svelte";
import { runAt, type GroupRun } from "./groups";
import type { LibraryCursor } from "./library-cursor.svelte";
import type { Selection } from "./selection.svelte";

/** Backend calls merging and splitting need (injectable for tests). */
export interface RegroupApi {
  mergeSeries(photoIds: number[]): Promise<RegroupResult>;
  splitSeries(photoId: number, before: number | null): Promise<RegroupResult>;
  resetSeries(photoId: number): Promise<RegroupResult>;
  assignSeries(assignments: SeriesAssignment[]): Promise<RegroupResult>;
  queryPhotos(query: PhotoQuery): Promise<PhotoPage>;
}

/** The timeline as regrouping uses it (the library store). */
export interface RegroupList {
  readonly photos: PhotoSummary[];
  readonly total: number;
  readonly runs?: readonly GroupRun[] | null;
  ensureLoaded(index: number): Promise<void>;
  refresh(): Promise<void>;
}

/** Where a regrouping is recorded for undo (the culling history). */
export interface History {
  record(step: Step): void;
  /** Undo and redo wait for this change. */
  during(work: Promise<unknown>): void;
}

/** Says what became of the photos, from the new series and the name of a
 * series' best photo. */
type Describe = (
  series: RegroupedSeries[],
  best: (s: RegroupedSeries) => string,
) => string | null;

/**
 * Merges and splits series, says what happened, and shows the result:
 * the new series are selected in the timeline. Each is one undoable step.
 */
export class Regroup {
  error = $state<string | null>(null);
  /** What the last merge or split did, until something else is done. */
  notice = $state<string | null>(null);
  /** Whether a change is under way: half a second in a large library. */
  working = $state(false);
  /** The undo or redo under way; never rejects. */
  private reassigning: Promise<void> | null = null;

  constructor(
    private readonly api: RegroupApi,
    private readonly list: RegroupList,
    private readonly selection: Selection,
    private readonly cursor: LibraryCursor,
    private readonly history: () => History,
    /** Shows these series in full where series are stacked. */
    private readonly expand: (seriesIds: number[]) => void = () => {},
  ) {}

  /** Whether the selection touches two series or more (a photo in none
   * counts as one), so that merging it changes something. */
  readonly mergeable: boolean = $derived.by(() => {
    let first: string | null = null;
    for (const index of this.selection.selected) {
      const unit = this.unitAt(index);
      if (first !== null && unit !== first) return true;
      first = unit;
    }
    return false;
  });

  /** The series a photo is in, or the photo itself in none; known from the
   * series counts when the photo is not loaded. */
  private unitAt(index: number): string {
    const seriesId =
      this.list.photos[index]?.series_id ??
      runAt(this.list.runs ?? null, index)?.group.series_id ??
      null;
    return seriesId === null ? `photo ${index}` : `series ${seriesId}`;
  }

  dismiss(): void {
    this.notice = null;
    this.error = null;
  }

  /** `m`: makes one series of everything selected. */
  async mergeSelected(): Promise<void> {
    if (!this.mergeable) return;
    const targets = await this.cursor.loadedTargets();
    if (!targets) {
      this.error = t("library.selectionChanged");
      return;
    }
    await this.merge(
      targets
        .map((i) => this.list.photos[i]?.id)
        .filter((id): id is number => id !== undefined),
    );
  }

  /** Merges the series (or single photo) at `index` with the series right
   * before or after it in the timeline. */
  async mergeWith(index: number, side: "previous" | "next"): Promise<void> {
    const other = this.neighbour(index, side);
    if (!other) return;
    await this.list.ensureLoaded(Math.max(index, other.start));
    const ids = [index, other.start].map((i) => this.list.photos[i]?.id);
    if (ids[0] !== undefined && ids[1] !== undefined)
      await this.merge([ids[0], ids[1]]);
  }

  /** The series right before or after the one (or the single photo) at
   * `index`, if there is one. */
  neighbour(index: number, side: "previous" | "next"): GroupRun | undefined {
    const runs = this.list.runs ?? null;
    const here = runAt(runs, index);
    if (!here) return undefined;
    const whole = here.group.series_id !== null;
    const from = whole ? here.start : index;
    const to = whole ? here.start + here.group.count : index + 1;
    const other = runAt(runs, side === "previous" ? from - 1 : to);
    return other?.group.series_id == null ? undefined : other;
  }

  private merge(photoIds: number[]): Promise<void> {
    return this.change(
      () => this.api.mergeSeries(photoIds),
      ([merged], best) =>
        merged
          ? t("group.done.merged", {
              count: merged.photo_ids.length,
              best: best(merged),
            })
          : null,
    );
  }

  /** Breaks a photo's series in two: before the photo `before`, or where
   * the photos differ most. */
  split(photoId: number, before: number | null = null): Promise<void> {
    return this.change(
      () => this.api.splitSeries(photoId, before),
      ([first, second], best) => {
        const part = (s: RegroupedSeries) =>
          s.photo_ids.length === 1
            ? t("group.done.single", { best: best(s) })
            : t("group.done.part", {
                count: s.photo_ids.length,
                best: best(s),
              });
        return first && second
          ? t("group.done.split", { first: part(first), second: part(second) })
          : null;
      },
    );
  }

  /** Returns a merged or split series to the automatic grouping. */
  reset(photoId: number): Promise<void> {
    return this.change(
      () => this.api.resetSeries(photoId),
      () => t("group.done.reset"),
    );
  }

  /** Does one change, shows what became of the photos and records it. */
  private async change(
    act: () => Promise<RegroupResult>,
    describe: Describe,
  ): Promise<void> {
    // Right after an undo or redo this is a new action: it takes its turn.
    if (this.reassigning) await this.reassigning;
    // A second key press must not act on the photos of the first.
    if (this.working) return;
    this.dismiss();
    const work = this.perform(act, describe);
    this.history().during(work);
    await work;
  }

  private async perform(
    act: () => Promise<RegroupResult>,
    describe: Describe,
  ): Promise<void> {
    this.working = true;
    try {
      const result = await act();
      // Nothing changed (a series that was never merged or split).
      if (result.before.length === 0) return;
      this.history().record({
        undo: () => this.assign(result.before),
        redo: () => this.assign(result.after),
      });
      await this.show(result.series);
      const names = await this.bestNames(result.series);
      this.notice = describe(
        result.series,
        (s) => names[bestOf(s)] ?? t("group.done.unnamed"),
      );
    } catch (e) {
      this.error = ApiError.from(e).message;
    } finally {
      this.working = false;
    }
  }

  /** Puts photos back where they were, for undo and redo. */
  private assign(assignments: SeriesAssignment[]): Promise<void> {
    const work = this.reassign(assignments);
    const over = () => {
      this.reassigning = null;
    };
    this.reassigning = work.then(over, over);
    return work;
  }

  private async reassign(assignments: SeriesAssignment[]): Promise<void> {
    this.dismiss();
    this.working = true;
    try {
      const { series } = await this.api.assignSeries(assignments);
      await this.show(series);
    } finally {
      this.working = false;
    }
  }

  /** Shows the new series and selects the first (in capture order). */
  private async show(series: RegroupedSeries[]): Promise<void> {
    this.expand(
      series.map((s) => s.series_id).filter((id): id is number => id !== null),
    );
    // Expanding changes the filter, which reloads the timeline and drops
    // the selection: let that start before the refresh that replaces it.
    await tick();
    await this.list.refresh();
    const [first] = series;
    if (first) await this.cursor.selectSeries(first.series_id, first.photo_ids);
  }

  /** File names of the best photos, by photo id. */
  private async bestNames(
    series: RegroupedSeries[],
  ): Promise<Record<number, string>> {
    const ids = series.slice(0, 2).map(bestOf);
    const known = (photos: PhotoSummary[]) =>
      photos.filter((p) => ids.includes(p.id));
    let photos = known(this.list.photos);
    if (photos.length < ids.length)
      // Not loaded, or hidden by a filter.
      photos = await this.api
        .queryPhotos({ photo_ids: ids, limit: ids.length })
        .then((page) => page.photos)
        .catch(() => photos);
    return Object.fromEntries(photos.map((p) => [p.id, p.file_name]));
  }
}

const bestOf = (s: RegroupedSeries): number =>
  s.best_photo_id ?? s.photo_ids[0] ?? -1;
