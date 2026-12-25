import { SvelteMap } from "svelte/reactivity";
import {
  ApiError,
  chooseBest,
  queryPhotos,
  type DecisionView,
  type PhotoPage,
  type PhotoQuery,
  type PhotoSummary,
  type SeriesView,
} from "../api";
import type { Size } from "./compare-geometry";
import { chunks } from "./suggestions";

/** Backend calls the compare view needs (injectable for tests). */
export interface CompareApi {
  queryPhotos(query: PhotoQuery): Promise<PhotoPage>;
  chooseBest(photoId: number, best: boolean): Promise<SeriesView>;
}

/** Photos per query (the backend's limit). */
const QUERY_IDS = 1000;

/**
 * The photos being compared: what is known about them, kept current with
 * decisions, and the star of their series.
 */
export class ComparePhotos {
  byId = $state.raw<Readonly<Record<number, PhotoSummary>>>({});
  /** The photos have been asked for: one that is missing does not exist. */
  loaded = $state(false);
  error = $state<string | null>(null);
  /** Sizes read from the images themselves. */
  private readonly measured = new SvelteMap<number, Size>();
  private queue: Promise<void> = Promise.resolve();

  constructor(
    readonly ids: readonly number[],
    private readonly api: CompareApi = { queryPhotos, chooseBest },
  ) {}

  load(): Promise<void> {
    return this.enqueue(async () => {
      try {
        const pages = await Promise.all(
          chunks([...this.ids], QUERY_IDS).map((photo_ids) =>
            this.api.queryPhotos({ photo_ids, limit: photo_ids.length }),
          ),
        );
        this.byId = Object.fromEntries(
          pages.flatMap((page) => page.photos).map((p) => [p.id, p]),
        );
      } finally {
        this.loaded = true;
      }
    });
  }

  /** Shows decisions made here or undone. */
  apply(decisions: readonly DecisionView[]): void {
    const next = { ...this.byId };
    for (const d of decisions) {
      const p = next[d.photo_id];
      if (p) next[d.photo_id] = { ...p, flag: d.flag, rating: d.rating };
    }
    this.byId = next;
  }

  /** Whether every photo is in one series. */
  get oneSeries(): boolean {
    const series = this.ids.map((id) => this.byId[id]?.series_id ?? null);
    return series.every((id) => id !== null && id === series[0]);
  }

  /** The new pick becomes the best of its series, when the old one is in
   * the same series. */
  promoted(pickId: number, oldPickId: number): Promise<void> {
    return this.enqueue(async () => {
      const series = this.byId[pickId]?.series_id ?? null;
      if (series === null || series !== this.byId[oldPickId]?.series_id) return;
      this.star(await this.api.chooseBest(pickId, true));
    });
  }

  /** Makes a photo the best of its series, or withdraws the choice. */
  toggleBest(id: number): Promise<void> {
    return this.enqueue(async () => {
      const photo = this.byId[id];
      if (!photo || photo.series_id === null) return;
      this.star(await this.api.chooseBest(id, !photo.best_in_series));
    });
  }

  /** Full size of a photo, when known. */
  sizeOf(id: number | undefined): Size | null {
    if (id === undefined) return null;
    const measured = this.measured.get(id);
    if (measured) return measured;
    const { width, height } = this.byId[id] ?? {};
    return width && height ? { width, height } : null;
  }

  /** Learns a photo's size from its full image, or from its preview when
   * the catalog has none. */
  measure(id: number, size: Size, full: boolean): void {
    if (size.width <= 0 || size.height <= 0) return;
    if (!full && this.sizeOf(id)) return;
    const known = this.measured.get(id);
    if (known?.width === size.width && known.height === size.height) return;
    this.measured.set(id, size);
  }

  private star(series: SeriesView) {
    const next = { ...this.byId };
    for (const id of series.leaf_photo_ids) {
      const p = next[id];
      if (p) next[id] = { ...p, best_in_series: id === series.best_photo_id };
    }
    this.byId = next;
  }

  /** Runs calls one after the other, so the last choice wins. */
  private enqueue(run: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(async () => {
      this.error = null;
      try {
        await run();
      } catch (e) {
        this.error = ApiError.from(e).message;
      }
    });
    return this.queue;
  }
}
