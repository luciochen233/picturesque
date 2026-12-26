import { t } from "../i18n";
import {
  ApiError,
  type PhotoSummary,
  type ProjectView,
  type SeriesView,
} from "../api";
import type { LibraryCursor } from "./library-cursor.svelte";
import type { Projects } from "./projects.svelte";
import { readonlySet } from "./readonly-set";
import { isStacked, type StackView } from "./stack";

/** Backend calls needed here (injectable for tests). */
export interface PhotoProjectsApi {
  photoSeries(photoId: number): Promise<SeriesView>;
}

/** The photos to put into a project or take out of one. */
export interface PhotoSet {
  photoIds: number[];
  /** Whether their whole series are meant. */
  wholeSeries: boolean;
}

/** Where errors are shown, and undo waits for a change (culling). */
interface History {
  fail(message: string): void;
  during(work: Promise<unknown>): void;
}

/** Puts photos of the timeline into projects, and takes them out. */
export class PhotoProjects {
  /** What the dialog on screen adds to a project. */
  adding = $state.raw<PhotoSet | null>(null);

  constructor(
    private readonly api: PhotoProjectsApi,
    private readonly list: { readonly photos: PhotoSummary[] },
    private readonly cursor: LibraryCursor,
    private readonly view: Pick<StackView, "stacked" | "expanded">,
    /** The project whose photos are shown, if any. */
    readonly opened: () => ProjectView | null,
    private readonly projects: Pick<Projects, "takeOut">,
    private readonly history: () => History,
  ) {}

  /** Asks for the project to put the selected photos into, or the focused
   * one. `header`: they were chosen by the header of their series. */
  async add(header = false): Promise<void> {
    const photos = await this.chosen(header);
    if (photos) this.adding = photos;
  }

  /** Takes the selected photos out of the opened project. */
  async remove(header = false): Promise<void> {
    const project = this.opened();
    const photos = project && (await this.chosen(header));
    if (!photos) return;
    const { photoIds, wholeSeries } = photos;
    const work = this.projects.takeOut(project, photoIds, wholeSeries);
    this.history().during(work);
    await work;
  }

  /** The photos a button or menu is about, once they are loaded. */
  private async chosen(header: boolean): Promise<PhotoSet | null> {
    const history = this.history();
    const targets = await this.cursor.loadedTargets();
    if (!targets) {
      history.fail(t("library.selectionChanged"));
      return null;
    }
    const photos = targets
      .map((i) => this.list.photos[i])
      .filter((p): p is PhotoSummary => !!p);
    if (photos.length === 0) return null;
    const photoIds = photos.map((p) => p.id);
    const inSeries = photos.filter((p) => p.series_id !== null);
    const stacks = inSeries.filter((p) => isStacked(p, this.view));
    if (header || (stacks.length > 0 && stacks.length === inSeries.length))
      return { photoIds, wholeSeries: true };
    if (stacks.length === 0) return { photoIds, wholeSeries: false };
    // Stacks among photos of series shown in full: only the stacks stand
    // for their series.
    try {
      const whole = await Promise.all(
        stacks.map((p) => this.api.photoSeries(p.id)),
      );
      const all = [...photoIds, ...whole.flatMap((s) => s.photo_ids)];
      return { photoIds: [...readonlySet(all)], wholeSeries: false };
    } catch (e) {
      history.fail(ApiError.from(e).message);
      return null;
    }
  }
}
