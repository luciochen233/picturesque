import { t } from "../i18n";
import {
  ApiError,
  type PhotoPage,
  type PhotoQuery,
  type PhotoSummary,
  type SeriesEditView,
  type SeriesLevelView,
  type SeriesView,
} from "../api";
import type { Decided, Step } from "./culling.svelte";
import { runAt, type GroupRun } from "./groups";
import type { LibraryCursor } from "./library-cursor.svelte";
import type { Selection } from "./selection.svelte";
import { chunks, openSuggestedRejects, rejectedNote } from "./suggestions";
import type { PhotoView } from "./view-switch";

/** Backend calls the series keys need (injectable for tests). */
export interface SeriesApi {
  photoSeries(photoId: number): Promise<SeriesView>;
  editSeries(
    photoId: number,
    edit: SeriesEditView | null,
    level: SeriesLevelView,
  ): Promise<SeriesView>;
  chooseBest(photoId: number, best: boolean): Promise<SeriesView>;
  queryPhotos(query: PhotoQuery): Promise<PhotoPage>;
}

/** The timeline as the series keys use it (the library store). */
export interface SeriesList {
  readonly photos: PhotoSummary[];
  readonly total: number;
  readonly runs?: readonly GroupRun[] | null;
  refresh(): Promise<void>;
}

/** The culling history: rejects photos as one undoable step, and records
 * corrections of series. */
export interface Rejecter {
  flagPhotos(photos: Decided[], flag: "reject"): Promise<void>;
  record(step: Step): void;
  during(work: Promise<unknown>): void;
}

/** A comparison to show. */
export interface CompareRequest {
  /** Every photo of the series, or the selection in timeline order. */
  ids: number[];
  /** The photo the others are compared with. */
  pickId?: number;
  /** The first photo to compare with it, when not simply the next one. */
  activeId?: number;
  /** The ranking scores of a series. */
  scores?: Record<number, number | null>;
  /** The photos of a series, best first. */
  ranked?: number[];
}

/** The views that show a comparison. */
export type CompareView = Exclude<PhotoView, "preview">;

/** The most photo ids one `query_photos` call takes. */
const QUERY_IDS = 1000;

/**
 * The series keys: compare (`c`, Shift for the classic view), best (`b`), accept suggested rejects
 * (`a`), and split or join a series or pose (`s`, `j`). Each clears the
 * last error and note; the open comparison lives here too.
 */
export class SeriesActions {
  error = $state<string | null>(null);
  /** What the last `a` did; cleared by the next series action. */
  note = $state<string | null>(null);
  /** The open comparison. */
  compare = $state<CompareRequest | null>(null);
  /** The view that shows it. */
  compareView = $state<CompareView>("compare");
  /** The compared selection the loupe was opened from, which `c` goes back
   * to. (A series is looked up again.) */
  left = $state.raw<CompareRequest | null>(null);
  /** The candidate the comparison of a stacked series was on when it was
   * left for its stack: `c` there goes on with it. */
  private resume: { ids: number[]; candidate: number } | null = null;

  constructor(
    private readonly api: SeriesApi,
    private readonly list: SeriesList,
    private readonly selection: Selection,
    private readonly cursor: LibraryCursor,
    private readonly culling: () => Rejecter,
  ) {}

  /** Runs `action` for the target photo of a series, reporting errors. */
  private async onSeries(
    action: (photo: PhotoSummary, index: number) => Promise<void>,
  ): Promise<void> {
    const target = this.cursor.target();
    if (!target || target.photo.series_id === null) return;
    this.error = null;
    this.note = null;
    try {
      await action(target.photo, target.index);
    } catch (e) {
      this.error = ApiError.from(e).message;
    }
  }

  /** `s` / `j`: splits the series before the target photo, or joins it to
   * the photo taken before it; again removes the correction. Shift works
   * on the pose instead. */
  correct(
    edit: SeriesEditView,
    level: SeriesLevelView = "group",
  ): Promise<void> {
    const work = this.applyCorrection(edit, level);
    this.culling().during(work);
    return work;
  }

  private async applyCorrection(
    edit: SeriesEditView,
    level: SeriesLevelView,
  ): Promise<void> {
    const target = this.cursor.target();
    if (!target) return;
    const { photo, index } = target;
    this.error = null;
    this.note = null;
    // Poses exist for people and animals only.
    if (level === "pose" && (photo.series_id === null || photo.pose === null)) {
      this.error = t("library.posesOnly");
      return;
    }
    /** Sets the correction and shows its effect. */
    const apply = async (to: SeriesEditView | null) => {
      await this.api.editSeries(photo.id, to, level);
      await this.list.refresh();
    };
    try {
      const current = await this.api.photoSeries(photo.id);
      const was = level === "pose" ? current.pose_edit : current.edit;
      const to = was === edit ? null : edit;
      await apply(to);
      this.culling().record({
        undo: () => apply(was),
        redo: () => apply(to),
      });
      // A correction reorders the timeline: keep the focus on the photo.
      const at = this.list.photos.findIndex((p) => p?.id === photo.id);
      if (at >= 0 && at !== index && this.selection.focus === index)
        this.selection.moveTo(at, this.list.total);
    } catch (e) {
      this.error = ApiError.from(e).message;
    }
  }

  /** `c`: compares the selected photos, or else the whole series of the
   * target photo. */
  async openCompare(view: CompareView = "compare"): Promise<void> {
    this.error = null;
    this.note = null;
    const { selection, cursor } = this;
    const { left } = this;
    const shown = cursor.loupe === null ? null : cursor.target()?.photo;
    if (left && shown && left.ids.includes(shown.id)) {
      this.compareView = view;
      this.compare = { ...left, activeId: shown.id };
      this.left = null;
      cursor.loupe = null;
      return;
    }
    if (cursor.loupe === null && selection.size >= 2) {
      const targets = await cursor.loadedTargets();
      if (!targets) {
        this.error = t("library.selectionChanged");
        return;
      }
      const photos = targets
        .sort((a, b) => a - b)
        .map((i) => this.list.photos[i])
        .filter((p): p is PhotoSummary => !!p);
      const series = this.wholeSeries(targets, photos);
      if (series) return this.compareSeries(series.id, undefined, view);
      const focus = selection.focus;
      const from = focus === null ? undefined : this.list.photos[focus]?.id;
      const pick =
        photos.find((p) => p.best_in_series) ??
        photos.find((p) => p.flag === "pick") ??
        photos[0];
      this.compareView = view;
      this.compare = {
        ids: photos.map((p) => p.id),
        pickId: pick?.id,
        activeId:
          from !== pick?.id && photos.some((p) => p.id === from)
            ? from
            : undefined,
      };
      return;
    }
    const photo = cursor.target()?.photo;
    if (!photo || photo.series_id === null) {
      this.error = t("library.compareNeeds");
      return;
    }
    const { resume } = this;
    const onStack =
      cursor.loupe !== null && !cursor.inside && resume?.ids.includes(photo.id);
    return this.compareSeries(
      photo.id,
      onStack ? resume?.candidate : photo.id,
      view,
    );
  }

  /** The first selected photo when exactly the visible photos of one
   * series are selected: that compares the series, with its scores. */
  private wholeSeries(
    targets: number[],
    photos: PhotoSummary[],
  ): PhotoSummary | null {
    const run = runAt(this.list.runs ?? null, targets[0] ?? -1);
    const whole =
      !!run &&
      run.group.series_id !== null &&
      run.start === targets[0] &&
      run.group.count === targets.length &&
      targets.at(-1) === run.start + run.group.count - 1;
    return whole ? (photos[0] ?? null) : null;
  }

  /** Compares every photo of a photo's series with the best one, starting
   * with `from` (the photo it was opened from). */
  async compareSeries(
    photoId: number,
    from?: number,
    view: CompareView = "compare",
  ): Promise<void> {
    this.error = null;
    this.note = null;
    try {
      const series = await this.api.photoSeries(photoId);
      if (series.photo_ids.length < 2) {
        this.error = t("library.compareNeeds");
        return;
      }
      const pickId = series.best_photo_id ?? series.photo_ids[0];
      const ranking = series.ranking.map((r) => r.photo_id);
      this.compareView = view;
      this.compare = {
        ids: series.photo_ids,
        pickId,
        activeId: from === pickId ? undefined : from,
        scores: Object.fromEntries(
          series.ranking.map((r) => [r.photo_id, r.score]),
        ),
        ranked: [
          ...ranking,
          ...series.photo_ids.filter((id) => !ranking.includes(id)),
        ],
      };
      this.cursor.loupe = null;
    } catch (e) {
      this.error = ApiError.from(e).message;
    }
  }

  /** Shows the open comparison in the other view, on the same photo. */
  switchCompare(view: CompareView, activeId?: number, pickId?: number): void {
    if (!this.compare) return;
    this.compare = {
      ...this.compare,
      activeId,
      pickId: pickId ?? this.compare.pickId,
    };
    this.compareView = view;
  }

  /** Leaves the comparison for the loupe, on the photo at `index`; that is
   * a stack when it hides the `candidate`. */
  leaveForLoupe(index: number, pickId?: number, candidate?: number): void {
    const request = this.compare;
    if (!request) return;
    this.compare = null;
    this.left = request.scores
      ? null
      : { ...request, pickId: pickId ?? request.pickId };
    this.resume =
      candidate === undefined ? null : { ids: request.ids, candidate };
    this.cursor.open(index);
  }

  /** The loupe was closed: `c` no longer goes back to what it was left for. */
  forget(): void {
    this.left = null;
    this.resume = null;
  }

  /** Closes the comparison and selects the photo it ended on. */
  closeCompare(activeId: number | undefined): void {
    this.compare = null;
    const index = this.list.photos.findIndex((p) => p.id === activeId);
    if (index >= 0) this.selection.click(index);
  }

  /** `a`: rejects the open suggested rejects of the target photo's
   * series, as one undoable step. */
  acceptSuggestedRejects(): Promise<void> {
    return this.onSeries(async (photo) => {
      const series = await this.api.photoSeries(photo.id);
      const rejects = [];
      for (const ids of chunks(series.photo_ids, QUERY_IDS)) {
        const page = await this.api.queryPhotos({
          photo_ids: ids,
          limit: ids.length,
        });
        rejects.push(...openSuggestedRejects(page.photos));
      }
      if (rejects.length > 0)
        await this.culling().flagPhotos(rejects, "reject");
      this.note = rejectedNote(rejects.length);
    });
  }

  /** Makes a photo the best of its series. */
  async makeBest(photoId: number): Promise<void> {
    this.error = null;
    this.note = null;
    try {
      await this.api.chooseBest(photoId, true);
      await this.list.refresh();
    } catch (e) {
      this.error = ApiError.from(e).message;
    }
  }

  /** `b`: makes the target photo the best of its series, or withdraws
   * the choice when it already is. */
  chooseBest(): Promise<void> {
    return this.onSeries(async (photo) => {
      const series = await this.api.chooseBest(photo.id, !photo.best_in_series);
      // Recomputed synchronously: show it without waiting for the event.
      if (series.series_id !== null) await this.list.refresh();
    });
  }

  /** Runs the series key `key`; false when it is not one. */
  key(key: string, shift: boolean): boolean {
    const level: SeriesLevelView = shift ? "pose" : "group";
    const actions: Partial<Record<string, () => Promise<void>>> = {
      a: () => this.acceptSuggestedRejects(),
      b: () => this.chooseBest(),
      c: () => this.openCompare(shift ? "classic" : "compare"),
      s: () => this.correct("split", level),
      j: () => this.correct("join", level),
    };
    const action = actions[key.toLowerCase()];
    if (!action) return false;
    void action();
    return true;
  }
}
