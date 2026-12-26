import type {
  PhotoFacets,
  PhotoGroup,
  PhotoPage,
  PhotoQuery,
  PhotoSort,
  PhotoSummary,
} from "../api";
import { ApiError } from "../api";
import { groupRuns } from "./groups";
import { buildSections, type Section } from "./layout";
import { isCaptureSort } from "./library-views.svelte";
import { readonlySet } from "./readonly-set";

/** Backend calls the library needs (injectable for tests). */
export interface LibraryApi {
  queryPhotos(query: PhotoQuery): Promise<PhotoPage>;
  photoFacets(filter?: PhotoQuery): Promise<PhotoFacets>;
  photoGroups(filter?: PhotoQuery): Promise<PhotoGroup[]>;
}

const PAGE = 300;
/** The largest page the backend gives, for loading many photos at once. */
const MAX_PAGE = 1000;

/** Photos to show in a given order (search results), with a heading. */
export interface Ranking {
  ids: number[];
  label: string;
}

/** How far a list is loaded. A reload starts a new one, so that a page
 * asked for before it is never added to the new list. */
interface Pager {
  query: PhotoQuery;
  /** Where the next page starts; `null` when every photo is loaded. */
  cursor: string | null;
  queue: Promise<void>;
}

const pager = (query: PhotoQuery, cursor: string | null): Pager => ({
  query,
  cursor,
  queue: Promise.resolve(),
});

/**
 * The timeline's data: day counts and series (so the full layout is known
 * up front) and the photos, loaded page by page in newest-first order as
 * they are needed.
 */
export class LibraryStore {
  facets = $state<PhotoFacets | null>(null);
  /** Called with the old and new list when a refresh replaces the photos,
   * so positions held elsewhere (selection, loupe) can follow their photos. */
  onreorder: ((before: PhotoSummary[], after: PhotoSummary[]) => void) | null =
    null;

  /** Loaded photos; index i is the i-th photo of the timeline. Replaced,
   * never changed in place (there can be tens of thousands). */
  photos = $state.raw<PhotoSummary[]>([]);
  error = $state<string | null>(null);
  loading = $state(false);

  private pager = pager({}, null);
  private generation = 0;
  /** The load or refresh started last. */
  private latest: Promise<void> = Promise.resolve();
  /** Filters (and sort) applied to the timeline. */
  private filter: PhotoQuery = {};
  /** The sort `facets` were loaded for (sections follow it). */
  private sort = $state<PhotoSort | undefined>();
  /** Search results: photo ids best first, shown in that order. */
  private ranking: Ranking | null = null;
  /** The heading of the ranked list `facets` were loaded for. */
  private rankedLabel = $state<string | null>(null);
  /** The series of the timeline; `null` for orders without them. */
  private groups = $state.raw<PhotoGroup[] | null>(null);

  readonly sections: Section[] = $derived.by(() => {
    if (!this.facets) return [];
    const { days, total } = this.facets;
    if (this.rankedLabel === null) return buildSections(days, total, this.sort);
    const label = this.rankedLabel;
    return total > 0 ? [{ day: null, label, start: 0, count: total }] : [];
  });

  /** The series and the photos between them, in timeline order; `null` when
   * the timeline shows photos one after the other (the photos view, other
   * sorts, search results, or while the counts do not agree). */
  readonly runs = $derived(
    this.groups && groupRuns(this.groups, this.sections),
  );

  constructor(private readonly api: LibraryApi) {}

  get total(): number {
    return this.facets?.total ?? 0;
  }

  /** The timeline's order by capture time; `null` for other orders. */
  get timeOrder(): "ascending" | "descending" | null {
    const sort = this.sort ?? "captured_desc";
    if (this.rankedLabel !== null || !isCaptureSort(sort)) return null;
    return sort === "captured_asc" ? "ascending" : "descending";
  }

  /**
   * Applies new filters and reloads. With `ranking`, shows only those
   * photos (that match the filters) in the ranking's order.
   */
  setFilter(filter: PhotoQuery, ranking: Ranking | null = null): Promise<void> {
    this.filter = filter;
    this.ranking = ranking;
    return this.load();
  }

  /** Applies filters that only show more or fewer photos of some series.
   * The view stays where it is, and positions follow their photos. */
  updateFilter(filter: PhotoQuery): Promise<void> {
    this.filter = filter;
    return this.refresh();
  }

  /** Which of these photos the filters (and the search) let through,
   * whether or not their series is stacked. */
  async matching(photoIds: number[]): Promise<ReadonlySet<number>> {
    const found = this.ranking && readonlySet(this.ranking.ids);
    const ids = found ? photoIds.filter((id) => found.has(id)) : photoIds;
    if (ids.length === 0) return readonlySet();
    const { photos } = await this.api.queryPhotos({
      ...this.filter,
      collapse_series: undefined,
      expanded_series: undefined,
      photo_ids: ids,
      limit: ids.length,
    });
    return readonlySet(photos.map((p) => p.id));
  }

  /** The series matching `query`; `null` without them, which shows the
   * photos one after the other. The backend has none where every photo is
   * at its own time (`flat`), or for orders other than by time. */
  private async groupsOf(query: PhotoQuery): Promise<PhotoGroup[] | null> {
    if (query.flat || !isCaptureSort(query.sort ?? "captured_desc"))
      return null;
    try {
      return await this.api.photoGroups(query);
    } catch {
      return null;
    }
  }

  /** Loads the ranked photos that match the filters, in ranking order. */
  private async loadRanked(ranking: Ranking, generation: number) {
    const query = { ...this.filter, photo_ids: ranking.ids };
    const [facets, page] = await Promise.all([
      this.api.photoFacets(query),
      this.api.queryPhotos({ ...query, limit: MAX_PAGE }),
    ]);
    if (generation !== this.generation) return;
    const position: Record<number, number> = {};
    ranking.ids.forEach((id, i) => (position[id] = i));
    this.sort = this.filter.sort;
    this.rankedLabel = ranking.label;
    this.facets = facets;
    this.groups = null;
    this.photos = [...page.photos].sort(
      (a, b) => (position[a.id] ?? 0) - (position[b.id] ?? 0),
    );
    this.pager = pager(query, null);
  }

  /** (Re)loads the counts and the first page. */
  load(): Promise<void> {
    return this.follow(this.loadFirst());
  }

  /**
   * Reloads the counts and the photos loaded so far, in place, so the view
   * keeps its scroll position (used when series or best photos change).
   */
  refresh(): Promise<void> {
    return this.follow(this.reload());
  }

  /** Resolves once the newest load or refresh is done: one that is
   * overtaken by a newer one ends without changing anything. */
  async settled(): Promise<void> {
    let seen;
    do {
      seen = this.latest;
      await seen;
    } while (seen !== this.latest);
  }

  private follow(work: Promise<void>): Promise<void> {
    this.latest = work;
    return this.settled();
  }

  private async loadFirst(): Promise<void> {
    const generation = ++this.generation;
    this.loading = true;
    this.error = null;
    try {
      if (this.ranking) {
        await this.loadRanked(this.ranking, generation);
        return;
      }
      const query = this.filter;
      const [facets, groups, page] = await Promise.all([
        this.api.photoFacets(query),
        this.groupsOf(query),
        this.api.queryPhotos({ ...query, limit: PAGE }),
      ]);
      if (generation !== this.generation) return;
      this.sort = query.sort;
      this.rankedLabel = null;
      this.facets = facets;
      this.groups = groups;
      this.photos = page.photos;
      this.pager = pager(query, page.next_cursor);
    } catch (e) {
      this.error = ApiError.from(e).message;
    } finally {
      this.loading = false;
    }
  }

  private async reload(): Promise<void> {
    const generation = ++this.generation;
    try {
      if (this.ranking) {
        const before = this.photos;
        await this.loadRanked(this.ranking, generation);
        if (generation === this.generation)
          this.onreorder?.(before, this.photos);
        return;
      }
      const query = this.filter;
      const [facets, groups] = await Promise.all([
        this.api.photoFacets(query),
        this.groupsOf(query),
      ]);
      const photos: PhotoSummary[] = [];
      let cursor: string | null = null;
      do {
        const missing = this.photos.length - photos.length;
        const page: PhotoPage = await this.api.queryPhotos({
          ...query,
          limit: Math.min(MAX_PAGE, Math.max(PAGE, missing)),
          cursor: cursor ?? undefined,
        });
        if (generation !== this.generation) return;
        photos.push(...page.photos);
        cursor = page.next_cursor;
        // More may have been loaded meanwhile: keep as many.
      } while (cursor !== null && photos.length < this.photos.length);
      this.sort = query.sort;
      // A refresh can overtake the load that cleared a search.
      this.rankedLabel = null;
      this.facets = facets;
      this.groups = groups;
      const before = this.photos;
      this.photos = photos;
      this.pager = pager(query, cursor);
      this.onreorder?.(before, photos);
    } catch (e) {
      if (generation === this.generation) this.error = ApiError.from(e).message;
    }
  }

  /** Reloads only the counts (after decisions changed). */
  async refreshFacets(): Promise<void> {
    const generation = this.generation;
    try {
      const query = this.ranking
        ? { ...this.filter, photo_ids: this.ranking.ids }
        : this.filter;
      const [facets, groups] = await Promise.all([
        this.api.photoFacets(query),
        this.ranking ? null : this.groupsOf(query),
      ]);
      if (generation !== this.generation) return;
      this.facets = facets;
      // The series do not change with a decision: without an answer, keep
      // the known ones.
      if (groups) this.groups = groups;
    } catch {
      // Stale counts are harmless; the next load fixes them.
    }
  }

  /** Loads pages until photo `index` is available (or there are no more),
   * also when the list is reloaded meanwhile. */
  async ensureLoaded(index: number): Promise<void> {
    let used;
    do {
      const list = (used = this.pager);
      list.queue = list.queue.then(() => this.loadUpTo(list, index));
      await list.queue;
    } while (used !== this.pager);
  }

  private async loadUpTo(list: Pager, index: number): Promise<void> {
    while (
      list === this.pager &&
      list.cursor !== null &&
      this.photos.length <= index
    ) {
      const far = index - this.photos.length >= MAX_PAGE;
      try {
        const page = await this.api.queryPhotos({
          ...list.query,
          limit: far ? MAX_PAGE : PAGE,
          cursor: list.cursor,
        });
        if (list !== this.pager) return;
        this.photos = [...this.photos, ...page.photos];
        list.cursor = page.next_cursor;
      } catch (e) {
        this.error = ApiError.from(e).message;
        return;
      }
    }
  }

  /** Distinct cities among the loaded photos of a section. */
  places(section: Section): string[] {
    const seen: string[] = [];
    const end = Math.min(section.start + section.count, this.photos.length);
    for (let i = section.start; i < end; i++) {
      const city = this.photos[i]?.city;
      if (city && !seen.includes(city)) seen.push(city);
    }
    return seen;
  }
}
