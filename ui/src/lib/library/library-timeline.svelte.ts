import { tick, untrack } from "svelte";
import type { PhotoQuery, PhotoSummary } from "../api";
import type { Filters } from "./filters.svelte";
import type { LibrarySearch } from "./library-search.svelte";
import type { LibraryViews } from "./library-views.svelte";
import { readonlySet } from "./readonly-set";
import type { Selection } from "./selection.svelte";
import { Stacks } from "./stack";
import type { LibraryStore } from "./store.svelte";

/** What the loaded timeline is about. */
export interface Shown {
  /** Which photos: all, or those of a day or project (`LibraryViews`). */
  scope: string;
  /** Whether every series has a section of its own. */
  grouped: boolean;
  /** Whether filters were on. */
  filtered: boolean;
}

/** The place in the timeline to come back to, by photos. */
interface Kept {
  /** The current photo, or the first one on screen without one. */
  photo: number;
  current: boolean;
  selected: number[];
  /** `Selection.edits` when it was noted: a click since then wins. */
  edits: number;
}

export interface TimelineScope {
  filters: Filters;
  views: LibraryViews;
  store: LibraryStore;
  selection: Selection;
  search: LibrarySearch;
  /** A photo by its id, which may not be in the timeline. */
  photoById(id: number): Promise<PhotoSummary | null>;
  /** Index of the first photo on screen. */
  firstVisible(): number;
  /** Scrolls to a photo that is not the current one; false when no
   * timeline is on screen. */
  scrollTo(index: number): boolean;
}

/**
 * Keeps the timeline at what the filters and the view ask for. Other photos
 * start at the top with nothing selected; the same photos in the order of
 * another view keep the current one, wherever it is then.
 */
export class LibraryTimeline {
  /** What is loaded; `null` before the first photos are. */
  shown = $state.raw<Shown | null>(null);
  readonly stacks: Stacks;
  private applied: Promise<void> = Promise.resolve();
  private run = 0;
  /** What it was asked for last, and will be about. */
  private last: Record<"all" | "view" | "photos" | "from", string> | null =
    null;
  private next: Shown | null = null;
  /** The place not yet come back to. */
  private kept: Kept | null = null;

  constructor(private readonly scope: TimelineScope) {
    this.stacks = new Stacks(scope.filters, scope.store, () => this.settled());
  }

  /** Loads what the filters and the view ask for, if that changed. For an
   * effect, which then runs again when they change. */
  follow(): void {
    const { filters, views } = this.scope;
    const { search: text, active: filtered } = filters;
    const { scope, grouped, current } = views;
    const query = views.query(filters.toQuery());
    const next = { scope, grouped, filtered };
    untrack(() => this.apply(query, text, next, `${current} ${grouped}`));
  }

  /** Resolves when the timeline shows what the filters say. */
  async settled(): Promise<void> {
    // The effect that follows them runs first.
    await tick();
    await this.applied;
  }

  private apply(
    query: PhotoQuery,
    text: string,
    next: Shown,
    from: string,
  ): void {
    const { filters, search, selection, store } = this.scope;
    const { last } = this;
    const key = (without: PhotoQuery) =>
      JSON.stringify([{ ...query, ...without }, text]);
    const now = {
      all: key({}),
      // Expanding or stacking one series is still the same view.
      view: key({ expanded_series: undefined }),
      photos: key({
        expanded_series: undefined,
        flat: undefined,
        sort: undefined,
      }),
      from,
    };
    this.last = now;
    this.next = next;
    if (now.all === last?.all) {
      // Only the timeline itself was away, for an overview.
      if (from !== last.from && selection.focus === null)
        this.kept = this.place();
      this.applied = this.applied.then(() => this.arrive(this.run));
      return;
    }
    const run = ++this.run;
    if (now.view === last?.view && !search.searching) {
      // The place in the timeline stays.
      this.applied = store.updateFilter(query).then(() => this.arrive(run));
      return;
    }
    if (now.photos !== last?.photos) this.kept = null;
    else if (now.from !== last.from) this.kept = this.place();
    // The photos move, so their positions mean nothing any more.
    if (last) selection.clear();
    if (this.kept) this.kept.edits = selection.edits;
    filters.save();
    search.text = text;
    this.applied = search.apply(query, text).then(() => this.arrive(run));
  }

  /** The photos asked for are loaded, unless others were since. */
  private async arrive(run: number): Promise<void> {
    if (run !== this.run) return;
    this.shown = this.next;
    await this.comeBack(run);
  }

  /** What to come back to in another order of the same photos. */
  private place(): Kept | null {
    const { store, selection, firstVisible } = this.scope;
    const { focus, edits } = selection;
    // Not there yet since the last change of view.
    if (this.kept?.edits === edits) return this.kept;
    const first = firstVisible();
    // Nothing to come back to at the very top.
    if (focus === null && first === 0) return null;
    const id = (index: number) => store.photos[index]?.id;
    const photo = id(focus ?? first);
    if (photo === undefined) return null;
    const selected = [...selection.selected].map(id);
    return {
      photo,
      current: focus !== null,
      // All of them or one: part of a selection would be a surprise.
      selected: selected.every((i) => i !== undefined) ? selected : [photo],
      edits,
    };
  }

  /** Goes back to the place kept, now that the photos are loaded. */
  private async comeBack(run: number): Promise<void> {
    const { store, selection, photoById, scrollTo } = this.scope;
    const { kept } = this;
    if (!kept) return;
    const place = await this.stacks
      .find(kept.photo, photoById)
      .catch(() => null);
    // Meanwhile another view was asked for, or something was clicked.
    if (run !== this.run || kept !== this.kept) return;
    if (!place || kept.edits !== selection.edits) {
      this.kept = null;
      return;
    }
    if (!kept.current) {
      // The timeline draws the new order first.
      await tick();
      // Without a timeline on screen, the place is for when there is one.
      if (scrollTo(place.index)) this.kept = null;
      return;
    }
    this.kept = null;
    const ids = readonlySet(kept.selected);
    const found = store.photos.flatMap((p, i) => (ids.has(p.id) ? i : []));
    selection.set(found.length === ids.size ? found : [place.index]);
    selection.focus = place.index;
  }
}
