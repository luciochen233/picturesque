import { t, type MessageKey } from "../i18n";
import {
  ApiError,
  type PhotoQuery,
  type ProjectChange,
  type ProjectMembership,
  type ProjectView,
} from "../api";
import { narrows } from "./calendar-days";
import type { Step } from "./culling.svelte";
import { projectTitle } from "./project-title";

/** Backend calls projects need (injectable for tests). */
export interface ProjectsApi {
  projects(filter?: PhotoQuery): Promise<ProjectView[]>;
  createProject(
    name: string | null,
    photoIds: number[],
    wholeSeries?: boolean,
  ): Promise<ProjectView>;
  renameProject(id: number, name: string | null): Promise<ProjectView>;
  keepProject(id: number): Promise<ProjectView>;
  deleteProject(id: number): Promise<void>;
  restoreProject(id: number): Promise<ProjectView>;
  addToProject(
    id: number,
    photoIds: number[],
    wholeSeries?: boolean,
  ): Promise<ProjectChange>;
  removeFromProject(
    id: number,
    photoIds: number[],
    wholeSeries?: boolean,
  ): Promise<ProjectChange>;
  photoProjects(photoIds: number[]): Promise<ProjectMembership[]>;
}

/** What the last change did, and the way back. */
export interface ProjectNotice {
  /** In the language of the moment it is shown. */
  text: () => string;
  undo: () => Promise<void>;
}

type Failure = MessageKey & `projects.failed.${string}`;

/** The projects, and changes to them; each change is one undoable step. */
export class Projects {
  /** Newest first; `null` until loaded. */
  list = $state.raw<ProjectView[] | null>(null);
  /** Why the list could not be loaded. */
  error = $state<string | null>(null);
  /** Whether filters leave photos out of the counts in `list`. */
  filtered = $state(false);
  /** What the last change did, until something else is done. */
  notice = $state.raw<ProjectNotice | null>(null);
  /** Why the last change failed, in words. */
  failed = $state<string | null>(null);
  /** The user's own projects, and the suggested ones. */
  readonly mine: ProjectView[] = $derived(
    (this.list ?? []).filter((p) => !p.suggested),
  );
  readonly suggested: ProjectView[] = $derived(
    (this.list ?? []).filter((p) => p.suggested),
  );
  private filter: PhotoQuery = {};
  private generation = 0;
  private questions = 0;
  /** Changes, undo and redo take turns, in the order they were asked for. */
  private turn: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly api: ProjectsApi,
    /** Records a step for undo (the culling history). */
    private readonly record: (step: Step) => void = () => {},
    /** Called when the photos of a project changed. */
    private readonly onchanged: (project: ProjectView) => void = () => {},
    /** Undoes exactly this step in that history, for the notice's Undo. */
    private readonly undoStep: ((step: Step) => Promise<void>) | null = null,
    /** Called when a project was deleted. */
    private readonly ongone: () => void = () => {},
  ) {}

  /** Loads the projects with their photos matching `filter` (by default
   * that of the last time). */
  async load(filter: PhotoQuery = this.filter): Promise<void> {
    this.filter = filter;
    const generation = ++this.generation;
    try {
      const list = await this.api.projects(filter);
      if (generation !== this.generation) return;
      this.list = list;
      this.filtered = narrows(filter);
      this.error = null;
    } catch (e) {
      if (generation === this.generation) this.error = ApiError.from(e).message;
    }
  }

  dismiss(): void {
    this.notice = null;
    this.failed = null;
  }

  /** Makes a project of these photos; `null` when that failed. */
  create(
    name: string | null,
    photoIds: number[],
    wholeSeries = false,
  ): Promise<ProjectView | null> {
    return this.change("projects.failed.create", async () => {
      const made = await this.api.createProject(
        name?.trim() || null,
        photoIds,
        wholeSeries,
      );
      this.changed(made);
      this.done(
        () =>
          t("projects.done.created", {
            title: projectTitle(made),
            photos: t("count.photos", { count: made.photos }),
          }),
        () => this.drop(made.id),
        async () => this.changed(await this.api.restoreProject(made.id)),
      );
      return made;
    });
  }

  /** Names a project; a blank name goes back to its place and days. */
  rename(project: ProjectView, name: string): Promise<ProjectView | null> {
    const to = name.trim() || null;
    const from = project.name;
    if (to === from) return Promise.resolve(project);
    const send = async (name: string | null) => {
      const named = await this.api.renameProject(project.id, name);
      this.update(named);
      return named;
    };
    return this.change("projects.failed.rename", async () => {
      const named = await send(to);
      this.done(
        null,
        () => send(from),
        () => send(to),
      );
      return named;
    });
  }

  /** Makes a suggested project the user's. Not a step to undo: nothing is
   * lost by it, and nothing makes a project a suggestion again. */
  keep(project: ProjectView): Promise<ProjectView | null> {
    return this.change("projects.failed.keep", async () => {
      const kept = await this.api.keepProject(project.id);
      this.update(kept);
      return kept;
    });
  }

  /** Deletes a project, or dismisses a suggested one; never its photos.
   * Returns whether that worked. */
  async remove(project: ProjectView): Promise<boolean> {
    const { id, suggested } = project;
    const title = projectTitle(project);
    const removed = await this.change("projects.failed.delete", async () => {
      await this.drop(id);
      // Gone at once, and not only when the list is loaded again.
      this.list = this.list?.filter((p) => p.id !== id) ?? null;
      this.done(
        () =>
          suggested
            ? t("projects.done.dismissed", { title })
            : t("projects.done.deleted", { title }),
        async () => this.changed(await this.api.restoreProject(id)),
        () => this.drop(id),
      );
      return true;
    });
    return removed ?? false;
  }

  /** Adds photos to a project; returns those that were not in it. */
  add(
    project: ProjectView,
    photoIds: number[],
    wholeSeries = false,
  ): Promise<number[] | null> {
    return this.change("projects.failed.add", () =>
      this.put(project, photoIds, wholeSeries),
    );
  }

  /** Takes photos out of a project; returns those that were in it. */
  takeOut(
    project: ProjectView,
    photoIds: number[],
    wholeSeries = false,
  ): Promise<number[] | null> {
    return this.change("projects.failed.takeOut", () =>
      this.take(project, photoIds, wholeSeries),
    );
  }

  /** Takes photos out of a project that has them all, else adds them. Of
   * whole series it may still lack some photos: those are added first. */
  async toggle(
    project: ProjectView,
    photoIds: number[],
    hasAll: boolean,
    wholeSeries = false,
  ): Promise<void> {
    if (!hasAll || wholeSeries) {
      const added = await this.add(project, photoIds, wholeSeries);
      if (!hasAll || added === null || added.length > 0) return;
    }
    await this.takeOut(project, photoIds, wholeSeries);
  }

  /** How many of these photos each project has, by its id. `null` when that
   * failed, or when something newer was asked meanwhile. */
  async membership(
    photoIds: number[],
  ): Promise<Readonly<Record<number, number>> | null> {
    const question = ++this.questions;
    try {
      const found = await this.api.photoProjects(photoIds);
      if (question !== this.questions) return null;
      return Object.fromEntries(found.map((m) => [m.project_id, m.photos]));
    } catch (e) {
      if (question === this.questions)
        this.failed = t("projects.failed.membership", {
          error: ApiError.from(e).message,
        });
      return null;
    }
  }

  private async drop(id: number): Promise<void> {
    await this.api.deleteProject(id);
    this.ongone();
  }

  private async put(
    project: ProjectView,
    photoIds: number[],
    wholeSeries: boolean,
  ): Promise<number[]> {
    const { id } = project;
    const change = await this.api.addToProject(id, photoIds, wholeSeries);
    this.moved(change, "projects.done.added", {
      undo: (ids) => this.api.removeFromProject(id, ids),
      redo: (ids) => this.api.addToProject(id, ids),
    });
    return change.photo_ids;
  }

  private async take(
    project: ProjectView,
    photoIds: number[],
    wholeSeries: boolean,
  ): Promise<number[]> {
    const { id } = project;
    const change = await this.api.removeFromProject(id, photoIds, wholeSeries);
    this.moved(change, "projects.done.takenOut", {
      undo: (ids) => this.api.addToProject(id, ids),
      redo: (ids) => this.api.removeFromProject(id, ids),
    });
    return change.photo_ids;
  }

  /** Says and records that photos were added or taken out, if any were:
   * undo touches only those. */
  private moved(
    { project, photo_ids }: ProjectChange,
    text: "projects.done.added" | "projects.done.takenOut",
    way: Record<"undo" | "redo", (ids: number[]) => Promise<ProjectChange>>,
  ): void {
    this.changed(project);
    if (photo_ids.length === 0) return;
    this.done(
      () => t(text, { count: photo_ids.length, title: projectTitle(project) }),
      async () => this.changed((await way.undo(photo_ids)).project),
      async () => this.changed((await way.redo(photo_ids)).project),
    );
  }

  /** What the list shows of a project, right after it changed; its counts
   * under the filters come with the list. */
  private update({ id, name, suggested }: ProjectView): void {
    this.list =
      this.list?.map((p) => (p.id === id ? { ...p, name, suggested } : p)) ??
      null;
  }

  private changed(project: ProjectView): void {
    this.update(project);
    this.onchanged(project);
  }

  /** Records a change that was just made, and says so with `text`. */
  private done(
    text: (() => string) | null,
    undo: () => Promise<unknown>,
    redo: () => Promise<unknown>,
  ): void {
    // The notice's Undo and the history undo the same step: whichever comes
    // second finds nothing left to do.
    let made = true;
    const turn = (to: boolean, act: () => Promise<unknown>) => () =>
      this.inTurn(async () => {
        if (made === to) return;
        this.dismiss();
        await act();
        made = to;
      }).then(() => this.load());
    const step: Step = { undo: turn(false, undo), redo: turn(true, redo) };
    this.record(step);
    if (!text) return;
    const { undoStep } = this;
    this.notice = {
      text,
      undo: () => (undoStep ? undoStep(step) : this.attempt(step.undo)),
    };
  }

  /** Undoes without a history, where nobody else reports a failure. */
  private async attempt(undo: () => Promise<void>): Promise<void> {
    try {
      await undo();
    } catch (e) {
      this.failed = t("projects.failed.undo", {
        error: ApiError.from(e).message,
      });
    }
  }

  /** Makes one change and loads the list again; `null` when it failed. */
  private async change<T>(
    failure: Failure,
    act: () => Promise<T>,
  ): Promise<T | null> {
    try {
      const result = await this.inTurn(() => {
        this.dismiss();
        return act();
      });
      await this.load();
      return result;
    } catch (e) {
      this.failed = t(failure, { error: ApiError.from(e).message });
      return null;
    }
  }

  private inTurn<T>(task: () => Promise<T>): Promise<T> {
    const work = this.turn.then(task);
    this.turn = work.catch(() => {});
    return work;
  }
}
