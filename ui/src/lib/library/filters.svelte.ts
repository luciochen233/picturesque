import { SvelteSet } from "svelte/reactivity";
import type {
  CameraKey,
  PhotoQuery,
  PhotoSort,
  PhotoSummary,
  SeriesFilter,
  SuggestedReject,
} from "../api";
import { chipsOf, type Chip } from "./filter-chips";
import type { Shooting } from "./shooting";

type Flag = PhotoSummary["flag"];

/** A place filter: a country, optionally narrowed to a city. */
export interface PlaceFilter {
  country_code: string;
  city?: string;
  label: string;
}

/** Photos with (`true`) or without people, or with one, two or three
 * (`few`), or more (`many`). */
export type PeopleFilter = boolean | "one" | "few" | "many";

/** The photos of a project, or those in none. */
export type ProjectChoice = { id: number; title: string } | "none";

const STORAGE_KEY = "picturesque.library.filters";
/** The timeline order, kept across runs and folders. */
const SORT_KEY = "picturesque.library.sort";
/** How many faces photos with so many people have. */
const FACES = {
  one: { min: 1, max: 1 },
  few: { min: 2, max: 3 },
  many: { min: 4 },
} as const;

/** A technical score that can be filtered on. */
export type Score =
  "sharpness" | "exposure" | "noise" | "aesthetic" | "critique";

interface Saved {
  from: string;
  to: string;
  flags: Flag[];
  autoPicked: boolean;
  suggested: SuggestedReject[];
  minRating: number;
  series: SeriesFilter | null;
  project: ProjectChoice | null;
  shooting: Shooting;
  camera: CameraKey | null;
  lens: string | null;
  place: PlaceFilter | null;
  minScores: Record<Score, number>;
  bestOnly: boolean;
  hideClosedEyes: boolean;
  people: PeopleFilter | null;
  person: number | null;
  search: string;
  stacked: boolean;
  sort: PhotoSort;
}

const NO_SCORES: Record<Score, number> = {
  sharpness: 0,
  exposure: 0,
  noise: 0,
  aesthetic: 0,
  critique: 0,
};

/** The library's filters. Kept for the session (sessionStorage). */
export class Filters {
  from = $state("");
  to = $state("");
  flags = $state<Flag[]>([]);
  /** Auto-picked photos; with flags, photos matching either. */
  autoPicked = $state(false);
  /** Suggested rejects for these reasons; like `autoPicked`, photos
   * matching any of them or the flags. */
  suggested = $state<SuggestedReject[]>([]);
  minRating = $state(0);
  series = $state<SeriesFilter | null>(null);
  project = $state.raw<ProjectChoice | null>(null);
  /** Ranges of ISO, shutter speed, aperture and focal length. */
  shooting = $state.raw<Shooting>({});
  camera = $state<CameraKey | null>(null);
  cameraLabel = $state("");
  lens = $state<string | null>(null);
  place = $state<PlaceFilter | null>(null);
  /** Minimum technical scores, 0–1 (0: any). */
  minScores = $state<Record<Score, number>>({ ...NO_SCORES });
  /** Hide series members other than the best photo. */
  bestOnly = $state(false);
  /** Hide photos where someone has closed eyes. */
  hideClosedEyes = $state(false);
  people = $state<PeopleFilter | null>(null);
  /** Only photos of this person (`people`). */
  person = $state<number | null>(null);
  /** A description to search for; results replace the timeline. */
  search = $state("");
  /** Timeline order. Not a filter: kept by `clear`. */
  sort = $state<PhotoSort>("captured_desc");
  /** Show each series as its best photo. Not a filter: kept by `clear`. */
  stacked = $state(false);
  /** Stacked series shown in full; not saved. */
  readonly expanded = new SvelteSet<number>();

  constructor(
    private readonly storage: Pick<
      Storage,
      "getItem" | "setItem"
    > | null = sessionStorageOrNull(),
    /** Where the sort order is kept for good (the filters last one run). */
    private readonly remembered: Pick<
      Storage,
      "getItem" | "setItem"
    > | null = null,
  ) {
    try {
      const sort = this.remembered?.getItem(SORT_KEY);
      if (sort) this.sort = sort as PhotoSort;
    } catch {
      // Unreadable: the default order.
    }
    try {
      const saved = JSON.parse(
        this.storage?.getItem(STORAGE_KEY) ?? "null",
      ) as Partial<Saved> | null;
      if (saved) {
        this.from = saved.from ?? "";
        this.to = saved.to ?? "";
        this.flags = saved.flags ?? [];
        this.autoPicked = saved.autoPicked ?? false;
        this.suggested = saved.suggested ?? [];
        this.minRating = saved.minRating ?? 0;
        this.series = saved.series ?? null;
        this.project = saved.project ?? null;
        this.shooting = saved.shooting ?? {};
        this.camera = saved.camera ?? null;
        this.lens = saved.lens ?? null;
        this.place = saved.place ?? null;
        this.minScores = { ...NO_SCORES, ...saved.minScores };
        this.bestOnly = saved.bestOnly ?? false;
        this.search = saved.search ?? "";
        this.hideClosedEyes = saved.hideClosedEyes ?? false;
        this.people = saved.people ?? null;
        this.person = saved.person ?? null;
        this.stacked = saved.stacked ?? false;
        this.sort = saved.sort ?? "captured_desc";
      }
    } catch {
      // Unreadable saved filters: start without filters.
    }
  }

  /** The filters as a `query_photos` query (without paging). */
  toQuery(): PhotoQuery {
    const q: PhotoQuery = {};
    if (this.from) q.from = this.from;
    if (this.to) q.to = this.to;
    if (this.flags.length > 0) q.flags = [...this.flags];
    if (this.autoPicked) q.auto_picked = true;
    if (this.suggested.length > 0) q.suggested_rejects = [...this.suggested];
    if (this.minRating > 0) q.min_rating = this.minRating;
    if (this.series) q.series = this.series;
    if (this.project === "none") q.no_project = true;
    else if (this.project) q.projects = [this.project.id];
    Object.assign(q, this.shooting);
    if (this.camera) q.camera = { ...this.camera };
    if (this.lens) q.lens = this.lens;
    if (this.place) {
      q.country_code = this.place.country_code;
      if (this.place.city) q.city = this.place.city;
    }
    if (this.minScores.sharpness > 0)
      q.min_sharpness = this.minScores.sharpness;
    if (this.minScores.exposure > 0) q.min_exposure = this.minScores.exposure;
    if (this.minScores.noise > 0) q.min_noise = this.minScores.noise;
    if (this.minScores.aesthetic > 0)
      q.min_aesthetic = this.minScores.aesthetic;
    if (this.minScores.critique > 0) q.min_critique = this.minScores.critique;
    if (this.hideClosedEyes) q.hide_closed_eyes = true;
    if (typeof this.people === "boolean") q.people = this.people;
    else if (this.people) q.faces = { ...FACES[this.people] };
    if (this.person !== null) q.person = this.person;
    if (this.bestOnly) q.best_only = true;
    if (this.sort !== "captured_desc") q.sort = this.sort;
    if (this.stacked) {
      q.collapse_series = true;
      if (this.expanded.size > 0)
        q.expanded_series = [...this.expanded].sort((a, b) => a - b);
    }
    return q;
  }

  /** Whether a decision about a photo changes which photos match. */
  get byDecision(): boolean {
    return (
      this.flags.length > 0 ||
      this.autoPicked ||
      this.suggested.length > 0 ||
      this.minRating > 0 ||
      this.series === "undecided" ||
      this.series === "decided"
    );
  }

  get active(): boolean {
    return this.chips.length > 0;
  }

  get chips(): Chip[] {
    return chipsOf(this);
  }

  toggleFlag(flag: Flag): void {
    this.flags = this.flags.includes(flag)
      ? this.flags.filter((f) => f !== flag)
      : [...this.flags, flag];
  }

  toggleSuggested(reason: SuggestedReject): void {
    this.suggested = this.suggested.includes(reason)
      ? this.suggested.filter((r) => r !== reason)
      : [...this.suggested, reason];
  }

  /** Expands a stacked series, or stacks it again. */
  toggleExpanded(seriesId: number): void {
    if (!this.expanded.delete(seriesId)) this.expanded.add(seriesId);
  }

  /** What a series shown in full was merged or split into is shown in full
   * too; stacked series stay stacked. `before`: the series these photos were
   * in. */
  followExpanded(
    seriesIds: readonly number[],
    before: readonly number[] = [],
  ): void {
    if (![...seriesIds, ...before].some((id) => this.expanded.has(id))) return;
    for (const id of seriesIds) this.expanded.add(id);
  }

  clear(): void {
    this.from = "";
    this.to = "";
    this.flags = [];
    this.autoPicked = false;
    this.suggested = [];
    this.minRating = 0;
    this.series = null;
    this.project = null;
    this.shooting = {};
    this.camera = null;
    this.lens = null;
    this.place = null;
    this.minScores = { ...NO_SCORES };
    this.bestOnly = false;
    this.hideClosedEyes = false;
    this.people = null;
    this.person = null;
    this.search = "";
  }

  /** Saves the filters for the rest of the session. */
  save(): void {
    const saved: Saved = {
      from: this.from,
      to: this.to,
      flags: this.flags,
      autoPicked: this.autoPicked,
      suggested: this.suggested,
      minRating: this.minRating,
      series: this.series,
      project: this.project,
      shooting: this.shooting,
      camera: this.camera,
      lens: this.lens,
      place: this.place,
      minScores: this.minScores,
      bestOnly: this.bestOnly,
      hideClosedEyes: this.hideClosedEyes,
      people: this.people,
      person: this.person,
      search: this.search,
      stacked: this.stacked,
      sort: this.sort,
    };
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch {
      // Storage may be unavailable (private mode); filters still work.
    }
    try {
      this.remembered?.setItem(SORT_KEY, this.sort);
    } catch {
      // The order is then forgotten when the app closes.
    }
  }
}

/** Browser storage that outlives the run, or `null` without it. */
export function persistentStorageOrNull(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function sessionStorageOrNull(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}
