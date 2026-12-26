import type {
  CalendarDay,
  DecisionChange,
  DecisionView,
  PhotoFacets,
  PhotoGroup,
  PhotoPage,
  PhotoQuery,
  PhotoSummary,
  ProjectChange,
  ProjectView,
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

interface Options {
  /** The day of each series; one day for all when left out. */
  days?: string[];
  /** The photos in the order they were taken (`flat`), when their series
   * overlap; else they are numbered in it. */
  taken?: number[];
  /** The photos of each project, by its id. */
  projects?: Record<number, number[]>;
}

/**
 * The backend's photos and series in memory, for tests of the whole
 * library view. `sizes` are those of the series found automatically; photos
 * are numbered in timeline order. The last photo of a series is its best.
 */
export class FakeLibrary {
  readonly projects: Record<number, number[]>;
  private taken: number[] | undefined;
  private rows: Row[] = [];
  private newestKey = 0;
  /** Photos chosen as the best of their series, newest last. */
  private chosen: number[] = [];

  constructor(
    sizes: number[],
    { days = [], taken, projects = {} }: Options = {},
  ) {
    this.projects = projects;
    this.taken = taken;
    sizes.forEach((size, auto) => {
      const day = days[auto] ?? DAY;
      for (let i = 0; i < size; i++) {
        const id = this.rows.length + 1;
        const photo = {
          id,
          day,
          captured_at: `${day}T10:00:00`,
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
      stack_size: 0,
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
    const { from, to, projects, no_project } = query;
    const ids = photo_ids && new Set(photo_ids);
    const within = (id: number, project: number) =>
      !!this.projects[project]?.includes(id);
    const inAny = (id: number) =>
      Object.keys(this.projects).some((p) => within(id, Number(p)));
    const order = query.flat && this.taken;
    const rows = order ? order.map((id) => this.row(id)) : this.rows;
    const found = rows
      .filter(
        ({ photo }) =>
          (!ids || ids.has(photo.id)) &&
          (!flags || flags.includes(photo.flag)) &&
          (!from || photo.day! >= from) &&
          (!to || photo.day! <= to) &&
          (projects ?? []).every((p) => within(photo.id, p)) &&
          (!no_project || !inAny(photo.id)),
      )
      .map((r) => this.photo(r.photo.id));
    if (!collapse_series) return found;
    // The best of the matching photos stands for its series.
    const stacks = new Map<number, number[]>();
    for (const { id, series_id } of found)
      if (series_id !== null)
        stacks.set(series_id, [...(stacks.get(series_id) ?? []), id]);
    return found.flatMap((p) => {
      if (p.series_id === null) return p;
      const stack = stacks.get(p.series_id)!;
      const best = this.best(this.members(p.id))!;
      const top = stack.includes(best) ? best : Math.max(...stack);
      if (p.id === top) return { ...p, stack_size: stack.length };
      return expanded_series?.includes(p.series_id) ? p : [];
    });
  }

  /** The days with photos, newest first, and how many they have. */
  private days(query: PhotoQuery) {
    const count: Record<string, number> = {};
    for (const { day } of this.matching(query))
      count[day!] = (count[day!] ?? 0) + 1;
    return Object.entries(count).map(([value, count]) => ({ value, count }));
  }

  private project(id: number): ProjectView {
    const photos = this.projects[id] ?? [];
    return {
      id,
      name: `Project ${id}`,
      place: null,
      first_day: null,
      last_day: null,
      photos: photos.length,
      series: 0,
      cover_id: photos[0] ?? null,
      suggested: false,
    };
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
      const days = this.days(query);
      const total = days.reduce((sum, d) => sum + d.count, 0);
      return {
        total,
        first_day: DAY,
        last_day: DAY,
        days,
        cameras: [],
        lenses: [],
        places: [],
        flags: [],
        auto_picked: 0,
        suggested_rejects: [],
        ratings: [0, 0, 0, 0, 0, 0],
        series: 0,
        series_undecided: 0,
      };
    },
    photoGroups: async (query: PhotoQuery = {}): Promise<PhotoGroup[]> => {
      if (query.flat) throw new Error("Photos at their own time have none.");
      const groups: PhotoGroup[] = [];
      for (const p of this.matching(query)) {
        const last = groups.at(-1);
        if (last && last.series_id === p.series_id && last.day === p.day)
          last.count += 1;
        else
          groups.push({
            series_id: p.series_id,
            day: p.day,
            count: 1,
            size: p.series_size,
            likeliness: p.series_id === null ? null : 0.9,
            // As the backend: not told for photos in no series.
            edited: p.series_id !== null && this.row(p.id).key !== null,
            start: p.series_id === null ? null : p.captured_at,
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

  /** The functions of `lib/api` for the calendar and the projects. */
  readonly overviews = {
    calendarDays: async (query: PhotoQuery = {}): Promise<CalendarDay[]> =>
      this.days(query).map(({ value, count }) => ({
        day: value,
        photos: count,
        series: 0,
        cover_id: 1,
      })),
    listProjects: async (_: PhotoQuery = {}): Promise<ProjectView[]> =>
      Object.keys(this.projects).map((id) => this.project(Number(id))),
    addToProject: async (id: number, ids: number[]): Promise<ProjectChange> => {
      const added = ids.filter((p) => !this.projects[id]!.includes(p));
      this.projects[id] = [...this.projects[id]!, ...added];
      return { project: this.project(id), photo_ids: added };
    },
    removeFromProject: async (
      id: number,
      ids: number[],
      whole = false,
    ): Promise<ProjectChange> => {
      const all = whole ? ids.flatMap((p) => this.members(p)) : ids;
      const removed = this.projects[id]!.filter((p) => all.includes(p));
      this.projects[id] = this.projects[id]!.filter((p) => !all.includes(p));
      return { project: this.project(id), photo_ids: removed };
    },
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
