import { describe, expect, it } from "vitest";
import { startingAt, warmPreviews } from "./compare-warm";

/** Loads that finish when told to. */
function loads() {
  const asked: string[] = [];
  const finish: (() => void)[] = [];
  const load = (url: string) => {
    asked.push(url);
    return new Promise<void>((resolve) => finish.push(resolve));
  };
  return { asked, finish, load };
}

const settle = () => new Promise((resolve) => setTimeout(resolve));
const urls = ["a", "b", "c", "d", "e", "f"];

describe("warmPreviews", () => {
  it("loads every image in order, four at a time", async () => {
    const { asked, finish, load } = loads();
    warmPreviews(urls, load);
    expect(asked).toEqual(["a", "b", "c", "d"]);
    finish[1]!();
    await settle();
    expect(asked).toEqual(["a", "b", "c", "d", "e"]);
    finish.forEach((done) => done());
    await settle();
    expect(asked).toEqual(urls);
  });

  it("starts nothing new once stopped", async () => {
    const { asked, finish, load } = loads();
    const stop = warmPreviews(urls, load);
    stop();
    finish.forEach((done) => done());
    await settle();
    expect(asked).toHaveLength(4);
  });

  it("does nothing without images", () => {
    const { asked, load } = loads();
    warmPreviews([], load);
    expect(asked).toEqual([]);
  });
});

describe("startingAt", () => {
  it("goes on from the item and then over the ones before it", () => {
    expect(startingAt([1, 2, 3, 4], 2)).toEqual([3, 4, 1, 2]);
    expect(startingAt([1, 2, 3], -1)).toEqual([1, 2, 3]);
    expect(startingAt([], 0)).toEqual([]);
  });
});
