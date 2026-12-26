import type { DecisionView, PhotoSummary } from "../api";
import { ApiError } from "../api";

type Flag = PhotoSummary["flag"];

export interface DecisionChange {
  photo_id: number;
  flag?: Flag;
  rating?: number;
}

/** Backend call culling needs (injectable for tests). */
export interface CullingApi {
  setDecisions(changes: DecisionChange[]): Promise<DecisionView[]>;
}

/** A photo's current decision, as culling needs it. */
export type Decided = Pick<PhotoSummary, "id" | "flag" | "rating">;

/** Where culling reads and updates photos (the timeline store). */
export interface PhotoList {
  photos: PhotoSummary[];
}

/** One step of the history: a decision, or something else done to the
 * photos (merging or splitting series). Both reject when they fail. */
export interface Step {
  undo(): Promise<void>;
  redo(): Promise<void>;
}

const HISTORY = 200;

/**
 * Applies pick/reject/rating changes to photos, keeps the loaded list in
 * sync, and keeps the undo/redo history of everything done to photos.
 */
export class Culling {
  error = $state<string | null>(null);
  private undoStack: Step[] = [];
  private redoStack: Step[] = [];
  /** Whether there is something to undo / redo. */
  canUndo = $state(false);
  canRedo = $state(false);
  private listeners: ((decisions: DecisionView[]) => void)[] = [];
  /** Changes under way: undo and redo wait for them, one by one. */
  private busy: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly api: CullingApi,
    private readonly list: PhotoList,
  ) {}

  flag(indices: Iterable<number>, flag: Flag): Promise<void> {
    return this.change(this.at(indices), { flag });
  }

  rate(indices: Iterable<number>, rating: number): Promise<void> {
    return this.change(this.at(indices), { rating });
  }

  /** Like `flag`, for photos that may not be loaded in the list. */
  flagPhotos(photos: Decided[], flag: Flag): Promise<void> {
    return this.change(photos, { flag });
  }

  ratePhotos(photos: Decided[], rating: number): Promise<void> {
    return this.change(photos, { rating });
  }

  /** Calls `listener` with every applied change (including undo and
   * redo); returns a function that stops it. */
  subscribe(listener: (decisions: DecisionView[]) => void): () => void {
    this.listeners = [...this.listeners, listener];
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  /** Adds a step that was just done, so that undo and redo cover it in
   * order with the decisions. */
  record(step: Step): void {
    this.undoStack.push(step);
    if (this.undoStack.length > HISTORY) this.undoStack.shift();
    this.redoStack = [];
    this.sync();
  }

  /** Lets undo and redo wait for `work`, which will record a step. */
  during(work: Promise<unknown>): void {
    this.busy = Promise.all([this.busy, work.catch(() => {})]);
  }

  undo(): Promise<void> {
    return this.inTurn(async () => {
      const step = this.undoStack.pop();
      if (!step) return;
      const done = await this.attempt(() => step.undo());
      (done ? this.redoStack : this.undoStack).push(step);
      this.sync();
    });
  }

  /** Undoes this step, wherever it is in the history: for the Undo button
   * of a message about it. Does nothing when it is undone already. */
  undoStep(step: Step): Promise<void> {
    return this.inTurn(async () => {
      const at = this.undoStack.indexOf(step);
      if (at < 0) return;
      this.undoStack.splice(at, 1);
      const done = await this.attempt(() => step.undo());
      if (done) this.redoStack.push(step);
      else this.undoStack.splice(at, 0, step);
      this.sync();
    });
  }

  redo(): Promise<void> {
    return this.inTurn(async () => {
      const step = this.redoStack.pop();
      if (!step) return;
      const done = await this.attempt(() => step.redo());
      (done ? this.undoStack : this.redoStack).push(step);
      this.sync();
    });
  }

  private inTurn(task: () => Promise<void>): Promise<void> {
    const turn = this.busy.then(task);
    this.busy = turn;
    return turn;
  }

  /** Runs `action`, reporting an error; returns whether it succeeded. */
  private async attempt(action: () => Promise<void>): Promise<boolean> {
    this.error = null;
    try {
      await action();
      return true;
    } catch (e) {
      this.error = ApiError.from(e).message;
      return false;
    }
  }

  private at(indices: Iterable<number>): Decided[] {
    return [...indices]
      .map((i) => this.list.photos[i])
      .filter((p): p is PhotoSummary => !!p);
  }

  private async change(
    photos: Decided[],
    change: { flag?: Flag; rating?: number },
  ): Promise<void> {
    // Skip photos the change would not alter, so undo only touches real changes.
    const affected = photos.filter(
      (p) =>
        (change.flag !== undefined && p.flag !== change.flag) ||
        (change.rating !== undefined && p.rating !== change.rating),
    );
    if (affected.length === 0) return;
    const before = affected.map((p) => ({
      photo_id: p.id,
      flag: p.flag,
      rating: p.rating,
    }));
    const after = affected.map((p) => ({ photo_id: p.id, ...change }));
    const work = this.attempt(() => this.send(after)).then((sent) => {
      if (sent)
        this.record({
          undo: () => this.send(before),
          redo: () => this.send(after),
        });
    });
    this.during(work);
    await work;
  }

  /** Sends changes and applies the results to the loaded photos. */
  private async send(changes: DecisionChange[]): Promise<void> {
    const results = await this.api.setDecisions(changes);
    const byId: Record<number, DecisionView> = {};
    for (const r of results) byId[r.photo_id] = r;
    this.list.photos = this.list.photos.map((p) => {
      const r = byId[p.id];
      return r ? { ...p, flag: r.flag, rating: r.rating } : p;
    });
    for (const listener of this.listeners) listener(results);
  }

  private sync() {
    this.canUndo = this.undoStack.length > 0;
    this.canRedo = this.redoStack.length > 0;
  }
}
