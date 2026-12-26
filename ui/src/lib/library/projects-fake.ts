import type { PhotoQuery, ProjectChange, ProjectView } from "../api";
import type { Step } from "./culling.svelte";
import type { ProjectsApi } from "./projects.svelte";

interface Row {
  view: Omit<ProjectView, "photos" | "series" | "cover_id">;
  photos: Set<number>;
  deleted: boolean;
}

/** The backend's projects in memory, for tests. Photos 1 to 3 are one
 * series; every other photo is in none. */
export class FakeProjects {
  readonly rows: Row[] = [];
  /** Commands called, newest last. */
  readonly calls: string[] = [];
  /** Makes the next command fail with this message. */
  failNext: string | null = null;

  /** Adds a project before those there are (the list is newest first). */
  has(over: Partial<ProjectView>, photos: number[] = []): number {
    const id = over.id ?? this.rows.length + 1;
    this.rows.unshift({
      view: {
        id,
        name: null,
        place: null,
        first_day: null,
        last_day: null,
        suggested: false,
        ...over,
      },
      photos: new Set(photos),
      deleted: false,
    });
    return id;
  }

  photosOf(id: number): number[] {
    return [...this.row(id).photos].sort((a, b) => a - b);
  }

  private row(id: number): Row {
    return this.rows.find((r) => r.view.id === id)!;
  }

  private view(id: number, filter: PhotoQuery = {}): ProjectView {
    const { view, photos } = this.row(id);
    const { photo_ids } = filter;
    const shown = [...photos].filter((p) => photo_ids?.includes(p) ?? true);
    return {
      ...view,
      photos: shown.length,
      series: 0,
      cover_id: shown[0] ?? null,
    };
  }

  private async call(name: string, id?: number): Promise<void> {
    this.calls.push(id === undefined ? name : `${name} ${id}`);
    const message = this.failNext;
    this.failNext = null;
    if (message !== null) throw new Error(message);
  }

  private whole(ids: number[], wholeSeries: boolean): number[] {
    const series = [1, 2, 3];
    return wholeSeries && ids.some((id) => series.includes(id))
      ? [...new Set([...ids, ...series])]
      : ids;
  }

  private change(
    id: number,
    ids: number[],
    act: (photos: Set<number>, id: number) => boolean,
  ): ProjectChange {
    const { photos, view } = this.row(id);
    const photo_ids = ids.filter((photo) => act(photos, photo));
    view.suggested = false;
    return { project: this.view(id), photo_ids };
  }

  readonly api: ProjectsApi = {
    projects: async (filter) => {
      await this.call("projects");
      return this.rows
        .filter((r) => !r.deleted)
        .map((r) => this.view(r.view.id, filter));
    },
    createProject: async (name, photoIds, wholeSeries = false) => {
      await this.call("create");
      return this.view(this.has({ name }, this.whole(photoIds, wholeSeries)));
    },
    renameProject: async (id, name) => {
      await this.call("rename", id);
      Object.assign(this.row(id).view, { name, suggested: false });
      return this.view(id);
    },
    keepProject: async (id) => {
      await this.call("keep", id);
      this.row(id).view.suggested = false;
      return this.view(id);
    },
    deleteProject: async (id) => {
      await this.call("delete", id);
      this.row(id).deleted = true;
    },
    restoreProject: async (id) => {
      await this.call("restore", id);
      this.row(id).deleted = false;
      return this.view(id);
    },
    addToProject: async (id, photoIds, wholeSeries = false) => {
      await this.call("add", id);
      return this.change(
        id,
        this.whole(photoIds, wholeSeries),
        (photos, photo) => !photos.has(photo) && !!photos.add(photo),
      );
    },
    removeFromProject: async (id, photoIds, wholeSeries = false) => {
      await this.call("take out", id);
      return this.change(
        id,
        this.whole(photoIds, wholeSeries),
        (photos, photo) => photos.delete(photo),
      );
    },
    photoProjects: async (photoIds) => {
      await this.call("membership");
      return this.rows
        .filter((r) => !r.deleted)
        .map((r) => ({
          project_id: r.view.id,
          photos: photoIds.filter((p) => r.photos.has(p)).length,
        }))
        .filter((m) => m.photos > 0);
    },
  };
}

/** The steps recorded, undone and redone as the culling history does. */
export class FakeHistory {
  private readonly done: Step[] = [];
  private readonly undone: Step[] = [];

  readonly record = (step: Step): void => void this.done.push(step);

  get size(): number {
    return this.done.length;
  }

  async undo(): Promise<void> {
    const step = this.done.pop()!;
    await step.undo();
    this.undone.push(step);
  }

  async redo(): Promise<void> {
    const step = this.undone.pop()!;
    await step.redo();
    this.done.push(step);
  }
}
