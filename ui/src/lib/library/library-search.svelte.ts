import { ApiError, type PhotoQuery } from "../api";
import type { Ranking } from "./store.svelte";

/** Backend call the search needs (injectable for tests). */
export interface SearchApi {
  searchPhotos(text: string): Promise<{ photo_id: number }[]>;
}

/** Where the search shows its results (the timeline store). */
export interface SearchTarget {
  setFilter(filter: PhotoQuery, ranking?: Ranking | null): Promise<void>;
}

/**
 * The library's search: the box's text, and showing either the photos
 * matching the filters or, with a search text, the search results in
 * their order. A newer search wins over one still running.
 */
export class LibrarySearch {
  /** The search box's text; searching starts on Enter. */
  text = $state("");
  error = $state<string | null>(null);
  searching = $state(false);
  /** The photos found, best first; `null` without a search. */
  found = $state.raw<number[] | null>(null);
  private run = 0;

  constructor(
    private readonly api: SearchApi,
    private readonly target: SearchTarget,
    /** The heading of the results, for a search text. */
    private readonly heading: (text: string) => string,
  ) {}

  /** Shows the photos matching `query`, or the search results for `text`. */
  async apply(query: PhotoQuery, text: string): Promise<void> {
    const run = ++this.run;
    if (!text) {
      this.error = null;
      this.searching = false;
      this.found = null;
      return this.target.setFilter(query);
    }
    this.searching = true;
    try {
      const results = await this.api.searchPhotos(text);
      if (run !== this.run) return;
      this.error = null;
      const ids = results.map((r) => r.photo_id);
      this.found = ids;
      await this.target.setFilter(query, {
        ids,
        label: this.heading(text),
      });
    } catch (e) {
      if (run !== this.run) return;
      this.error = ApiError.from(e).message;
      // Not the photos of an earlier search or view.
      this.found = null;
      await this.target.setFilter(query);
    } finally {
      if (run === this.run) this.searching = false;
    }
  }
}
