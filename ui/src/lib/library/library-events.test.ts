import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppEvent } from "../api";
import { followEvents } from "./library-events";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function follow() {
  let send: (event: AppEvent) => void = () => {};
  const unsubscribe = vi.fn();
  const scope = {
    onAppEvent: (handler: (event: AppEvent) => void) => {
      send = handler;
      return unsubscribe;
    },
    imported: vi.fn(),
    regrouped: vi.fn(),
    projects: vi.fn(),
    progress: [{ handle: vi.fn() }],
  };
  const stop = followEvents(scope);
  const imported = (n: number) =>
    send({ type: "pipeline_progress", imported: n } as AppEvent);
  return { scope, stop, unsubscribe, imported, send: (e: AppEvent) => send(e) };
}

describe("followEvents", () => {
  it("shows imported photos, but not one by one", () => {
    const { scope, imported } = follow();
    for (const n of [1, 2, 3]) imported(n);
    expect(scope.imported).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1500);
    expect(scope.imported).toHaveBeenCalledTimes(1);

    // Progress without new photos changes nothing.
    imported(3);
    vi.advanceTimersByTime(5000);
    expect(scope.imported).toHaveBeenCalledTimes(1);
    expect(scope.progress[0]!.handle).toHaveBeenCalledTimes(4);
  });

  it("shows changed series at once", () => {
    const { scope, send } = follow();
    send({ type: "series_changed" } as AppEvent);
    expect(scope.regrouped).toHaveBeenCalledTimes(1);
    expect(scope.projects).not.toHaveBeenCalled();
  });

  it("shows changed projects at once", () => {
    const { scope, send } = follow();
    send({ type: "projects_changed", projects: 2 });
    expect(scope.projects).toHaveBeenCalledTimes(1);
    expect(scope.regrouped).not.toHaveBeenCalled();
  });

  it("stops", () => {
    const { scope, imported, stop, unsubscribe } = follow();
    imported(1);
    stop();
    vi.advanceTimersByTime(5000);
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(scope.imported).not.toHaveBeenCalled();
  });
});
