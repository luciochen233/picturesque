import type { AppEvent } from "../api";

/** What the library does with the backend's events. */
export interface EventScope {
  onAppEvent(handler: (event: AppEvent) => void): () => void;
  /** Shows photos that were imported. */
  imported(): void;
  /** Shows series that changed. */
  regrouped(): void;
  /** Shows projects that changed. */
  projects(): void;
  /** Followers of background progress. */
  progress: { handle(event: AppEvent): void }[];
}

/** While importing, new photos show up at most this often. */
const LIVE_REFRESH_MS = 1500;

/** Keeps the library up to date with the backend; returns a function that
 * stops it. */
export function followEvents(scope: EventScope): () => void {
  let lastImported: number | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const unsubscribe = scope.onAppEvent((event) => {
    if (event.type === "pipeline_progress") {
      if (event.imported !== lastImported)
        timer ??= setTimeout(() => {
          timer = undefined;
          scope.imported();
        }, LIVE_REFRESH_MS);
      lastImported = event.imported;
    } else if (event.type === "series_changed") scope.regrouped();
    else if (event.type === "projects_changed") scope.projects();
    for (const follower of scope.progress) follower.handle(event);
  });
  return () => {
    unsubscribe();
    clearTimeout(timer);
  };
}
