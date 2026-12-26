import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PhotoRule, RuleCount } from "../api";
import { RuleCounter } from "./rule-count.svelte";

const BEST: PhotoRule = { any: [{ all: [{ kind: "best" }] }] };
const ALL: PhotoRule = { any: [] };

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("RuleCounter", () => {
  it("waits for a pause, then counts only the last rule", async () => {
    const count = vi.fn(async () => ({ photos: 12, total: 15 }));
    const counter = new RuleCounter(count, 300);
    expect(counter.state.kind).toBe("none");
    counter.ask(ALL);
    await vi.advanceTimersByTimeAsync(200);
    counter.ask(BEST);
    await vi.advanceTimersByTimeAsync(200);
    expect(count).not.toHaveBeenCalled();
    expect(counter.state.kind).toBe("counting");
    await vi.advanceTimersByTimeAsync(100);
    expect(count).toHaveBeenCalledExactlyOnceWith(BEST);
    expect(counter.state).toEqual({
      kind: "counted",
      count: { photos: 12, total: 15 },
    });
  });

  it("ignores the answer to an earlier rule, however late", async () => {
    const answers: ((count: RuleCount) => void)[] = [];
    const counter = new RuleCounter(
      () => new Promise((resolve) => answers.push(resolve)),
      0,
    );
    counter.ask(ALL);
    await vi.advanceTimersByTimeAsync(0);
    counter.ask(BEST);
    await vi.advanceTimersByTimeAsync(0);
    answers[1]!({ photos: 2, total: 15 });
    await vi.advanceTimersByTimeAsync(0);
    answers[0]!({ photos: 15, total: 15 });
    await vi.advanceTimersByTimeAsync(0);
    expect(counter.state).toMatchObject({ count: { photos: 2 } });

    // Nor does it show for a rule that is not finished.
    counter.ask(ALL);
    await vi.advanceTimersByTimeAsync(0);
    counter.ask(null);
    answers[2]!({ photos: 15, total: 15 });
    await vi.advanceTimersByTimeAsync(0);
    expect(counter.state.kind).toBe("none");
  });

  it("says why it could not count, and recovers", async () => {
    const count = vi
      .fn<(rule: PhotoRule) => Promise<RuleCount>>()
      .mockRejectedValueOnce(new Error("catalog is busy"))
      .mockResolvedValue({ photos: 1, total: 1 });
    const counter = new RuleCounter(count, 0);
    counter.ask(ALL);
    await vi.advanceTimersByTimeAsync(0);
    expect(counter.state).toEqual({ kind: "failed", error: "catalog is busy" });
    counter.ask(BEST);
    await vi.advanceTimersByTimeAsync(0);
    expect(counter.state.kind).toBe("counted");
  });
});
