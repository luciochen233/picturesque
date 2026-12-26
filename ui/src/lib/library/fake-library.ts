import type {
  DecisionChange,
  DecisionView,
  PhotoFacets,
  PhotoGroup,
  PhotoPage,
  PhotoQuery,
  PhotoSummary,
  RegroupResult,
  SeriesAssignment,
  SeriesView,
} from "../api";

const DAY = "2026-10-12";

interface Row {
  photo: PhotoSummary;
  /** The series found automatically. */
  auto: number;
  /** The series made by hand, which wins. */
  key: number | null;
}

/**
 * The backend's photos and series in memory, for tests of the whole
 * library view. `sizes` are those of the series found automatically; photos
 * are numbered in timeline order. The last photo of a series is its best.
 */
export class FakeLibrary {
  private rows: Row[] = [];
  private newestKey = 0;
  /** Photos chosen as the best of their series, newest last. */
  private chosen: number[] = [];

  constructor(sizes: number[]) {
    sizes.forEach((size, auto) => {
      for (let i = 0; i < size; i++) {
        const id = this.rows.length + 1;
        const photo = {
          id,
          day: DAY,
          captured_at: `${DAY}T10:00:00`,
          file_name: `${id}.jpg`,
          flag: "unflagged",
          rating: 0,
          has_image: true,
          has_raw: false,
          faces: 0,
        } as PhotoSummary;
        this.rows.push({ photo, auto, key: null });
      }
    });
  }

  photo(id: number): PhotoSummary {
    const members = this.members(id);
    const series = members.length > 1 ? members[0]! : null;
    const size = series === null ? 0 : members.length;
    return {
      ...this.row(id).photo,
      series_id: series,
      series_size: size,
      leaf_id: series,
      leaf_size: size,
      best_in_series: series !== null && this.best(members) === id,
    };
  }

  /** The ids of each series, and of each photo on its own. */
  get series(): number[][] {
    const all = new Map<number, number[]>();
    for (const { photo } of this.rows) {
      const ids = this.members(photo.id);
      all.set(ids[0]!, ids);
    }
    return [...all.values()];
  }

  private best(members: number[]): number | undefined {
    return (
      this.chosen.filter((id) => members.includes(id)).at(-1) ?? members.at(-1)
    );
  }

  private row(id: number): Row {
    return this.rows[id - 1]!;
  }

  private members(id: number): number[] {
    const { auto, key } = this.row(id);
    return this.rows
      .filter((r) => r.key === key && (key !== null || r.auto === auto))
      .map((r) => r.photo.id);
  }

  private matching(query: PhotoQuery): PhotoSummary[] {
    const { photo_ids, flags, collapse_series, expanded_series } = query;
    const ids = photo_ids && new Set(photo_ids);
    return this.rows
      .filter(
        ({ photo }) =>
          (!ids || ids.has(photo.id)) && (!flags || flags.includes(photo.flag)),
      )
      .map((r) => this.photo(r.photo.id))
      .filter(
        (p) =>
          !collapse_series ||
          p.series_id === null ||
          p.best_in_series ||
          expanded_series?.includes(p.series_id),
      );
  }

  /** The functions of `lib/api` the library uses. */
  readonly api = {
    queryPhotos: async (query: PhotoQuery): Promise<PhotoPage> => {
      const all = this.matching(query);
      const from = Number(query.cursor ?? 0);
      const to = from + Math.min(query.limit ?? 100, 1000);
      return {
        photos: all.slice(from, to),
        next_cursor: to < all.length ? String(to) : null,
      } as PhotoPage;
    },
    photoFacets: async (query: PhotoQuery = {}): Promise<PhotoFacets> => {
      const total = this.matching(query).length;
      return {
        total,
        first_day: DAY,
        last_day: DAY,
        days: total > 0 ? [{ value: DAY, count: total }] : [],
        cameras: [],
        lenses: [],
        places: [],
        flags: [],
        auto_picked: 0,
        ratings: [0, 0, 0, 0, 0, 0],
        series: 0,
        series_undecided: 0,
      };
    },
    photoGroups: async (query: PhotoQuery = {}): Promise<PhotoGroup[]> => {
      const groups: PhotoGroup[] = [];
      for (const p of this.matching(query)) {
        const last = groups.at(-1);
        if (last && last.series_id === p.series_id) last.count += 1;
        else
          groups.push({
            series_id: p.series_id,
            day: DAY,
            count: 1,
            size: p.series_size,
            likeliness: p.series_id === null ? null : 0.9,
            // As the backend: not told for photos in no series.
            edited: p.series_id !== null && this.row(p.id).key !== null,
            start: p.series_id === null ? null : `${DAY}T10:00:00`,
          });
      }
      return groups;
    },
    photoSeries: async (id: number): Promise<SeriesView> => {
      const { series_id } = this.photo(id);
      const ids = series_id === null ? [] : this.members(id);
      return {
        photo_id: id,
        series_id,
        photo_ids: ids,
        leaf_photo_ids: ids,
        best_photo_id: this.best(ids) ?? null,
        ranking: [...ids]
          .reverse()
          .map((photo_id) => ({ photo_id, score: 0.5 })),
        edited: this.row(id).key !== null,
      } as SeriesView;
    },
    chooseBest: async (id: number, best: boolean): Promise<SeriesView> => {
      this.chosen = this.chosen.filter((other) => other !== id);
      if (best) this.chosen.push(id);
      return this.api.photoSeries(id);
    },
    setDecisions: async (changes: DecisionChange[]): Promise<DecisionView[]> =>
      changes.map((c) => {
        const { photo } = this.row(c.photo_id);
        if (c.flag) photo.flag = c.flag;
        if (c.rating != null) photo.rating = c.rating;
        const { flag, rating } = photo;
        return { photo_id: c.photo_id, flag, rating } as DecisionView;
      }),
    mergeSeries: async (ids: number[]): Promise<RegroupResult> => {
      const key = ++this.newestKey;
      const all = new Set(ids.flatMap((id) => this.members(id)));
      return this.regroup([...all].map((id) => [id, key]));
    },
    splitSeries: async (
      id: number,
      before: number | null = null,
    ): Promise<RegroupResult> => {
      const ids = this.members(id);
      const cut =
        before === null ? Math.ceil(ids.length / 2) : ids.indexOf(before);
      const [first, second] = [++this.newestKey, ++this.newestKey];
      return this.regroup(ids.map((p, i) => [p, i < cut ? first : second]));
    },
    resetSeries: async (id: number): Promise<RegroupResult> =>
      this.regroup(
        this.row(id).key === null ? [] : this.members(id).map((p) => [p, null]),
      ),
    assignSeries: async (to: SeriesAssignment[]): Promise<RegroupResult> =>
      this.regroup(to.map((a) => [a.photo_id, a.group])),
  };

  private regroup(changes: [number, number | null][]): RegroupResult {
    const now = () =>
      changes.map(([id]) => ({ photo_id: id, group: this.row(id).key }));
    const before = now();
    for (const [id, key] of changes) this.row(id).key = key;
    const changed = new Set(changes.map(([id]) => id));
    return {
      series: this.series
        .filter((ids) => ids.some((id) => changed.has(id)))
        .map((ids) => ({
          series_id: ids.length > 1 ? ids[0]! : null,
          photo_ids: ids,
          best_photo_id: ids.length > 1 ? this.best(ids)! : null,
          likeliness: 0.9,
        })),
      before,
      after: now(),
    };
  }
}
