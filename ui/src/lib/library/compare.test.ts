import { describe, expect, it } from "vitest";
import { CompareState } from "./compare-state.svelte";

describe("CompareState", () => {
  it("pins the pick and starts on the given candidate", () => {
    const c = new CompareState([10, 11, 12, 13], 12, 13);
    expect(c.layout).toBe("duel");
    expect(c.pickId).toBe(12);
    expect(c.candidates).toEqual([10, 11, 13]);
    expect(c.candidateId).toBe(13);
    expect(c.activeId).toBe(13);
    expect(c.activePane).toBe("candidate");
  });

  it.each([
    ["no pick", undefined, undefined, 1, 2],
    ["a pick that is not among the photos", 99, undefined, 1, 2],
    ["an unknown active photo", 2, 99, 2, 1],
    ["the pick as the active photo", 2, 2, 2, 1],
  ])("falls back with %s", (_name, pick, active, pickId, candidateId) => {
    const c = new CompareState([1, 2, 3], pick, active);
    expect(c.pickId).toBe(pickId);
    expect(c.candidateId).toBe(candidateId);
  });

  it("moves through the candidates in a loop, skipping the pick", () => {
    const c = new CompareState([1, 2, 3, 4, 5], 3);
    const seen = [c.candidateId];
    for (let k = 0; k < 5; k++) {
      c.move(1);
      seen.push(c.candidateId);
    }
    expect(seen).toEqual([1, 2, 4, 5, 1, 2]);
    c.move(-2);
    expect(c.candidateId).toBe(5);
    c.move(-3);
    expect(c.candidateId).toBe(1);
    c.moveTo(0);
    expect(c.candidateId).toBe(1);
    c.moveTo(99);
    expect(c.candidateId).toBe(5);
    expect(c.pickId).toBe(3);
  });

  it("acts on the candidate until the pick is chosen, and again after moving", () => {
    const c = new CompareState([1, 2, 3], 1);
    c.select(1);
    expect(c.activePane).toBe("pick");
    expect(c.activeId).toBe(1);
    expect(c.candidateId).toBe(2);
    c.move(1);
    expect(c.activePane).toBe("candidate");
    expect(c.activeId).toBe(3);
    c.select(42);
    expect(c.activeId).toBe(3);
  });

  it("promotes the candidate and goes on with the one after it", () => {
    const c = new CompareState([1, 2, 3, 4, 5], 1, 3);
    expect(c.promote()).toEqual({ pickId: 3, oldPickId: 1 });
    expect(c.pickId).toBe(3);
    expect(c.candidates).toEqual([1, 2, 4, 5]);
    expect(c.candidateId).toBe(4);
    c.move(1);
    // Nothing follows the last photo: check it against the old pick.
    expect(c.promote()).toEqual({ pickId: 5, oldPickId: 3 });
    expect(c.candidateId).toBe(3);
  });

  it("does not go on with the old pick while another photo follows", () => {
    const c = new CompareState([1, 2, 3, 4], 3, 2);
    c.promote();
    expect(c.pickId).toBe(2);
    expect(c.candidateId).toBe(4);
  });

  it("swaps two photos", () => {
    const c = new CompareState([1, 2]);
    c.promote();
    expect([c.pickId, c.candidateId]).toEqual([2, 1]);
    c.promote();
    expect([c.pickId, c.candidateId]).toEqual([1, 2]);
  });

  it("shows one photo as the pick, with nothing to compare", () => {
    const c = new CompareState([7]);
    expect(c.pickId).toBe(7);
    expect(c.candidateId).toBeUndefined();
    expect(c.activeId).toBe(7);
    expect(c.visible).toEqual([]);
    c.move(1);
    expect(c.activeId).toBe(7);
    expect(c.promote()).toBeUndefined();
    expect(c.following()).toBeUndefined();
    const empty = new CompareState([]);
    empty.move(1);
    expect(empty.activeId).toBeUndefined();
  });

  it("slides the four-up window with the candidate", () => {
    const c = new CompareState([1, 2, 3, 4, 5, 6], 2);
    c.toggleLayout();
    expect(c.layout).toBe("four");
    expect(c.visible).toEqual([1, 3, 4]);
    c.move(2);
    expect(c.visible).toEqual([1, 3, 4]);
    c.move(1);
    expect(c.candidateId).toBe(5);
    expect(c.visible).toEqual([3, 4, 5]);
    c.moveTo(99);
    expect(c.visible).toEqual([4, 5, 6]);
    c.move(1);
    expect(c.visible).toEqual([1, 3, 4]);
    c.move(-1);
    expect(c.visible).toEqual([4, 5, 6]);
    c.moveTo(0);
    expect(c.visible).toEqual([1, 3, 4]);
    // Promoting keeps the window full and on the candidate.
    c.moveTo(99);
    c.promote();
    expect(c.pickId).toBe(6);
    expect(c.visible).toContain(c.candidateId);
    expect(c.visible).toHaveLength(3);
    expect(new CompareState([1, 2, 3]).visible).toEqual([2, 3]);
  });

  it("finds the following candidate, starting over and skipping", () => {
    const c = new CompareState([1, 2, 3, 4], 2, 4);
    expect(c.following()).toBe(1);
    expect(c.following((id) => id !== 1)).toBe(3);
    expect(c.following(() => false)).toBeUndefined();
    // The only candidate has no other to follow it.
    expect(new CompareState([1, 2]).following()).toBeUndefined();
  });

  it("keeps the zoom while candidates change and pans within the photos", () => {
    const c = new CompareState([1, 2, 3]);
    c.pane = { width: 800, height: 600 };
    const photos = [
      { width: 8000, height: 6000 },
      { width: 4000, height: 6000 },
    ];
    c.toggleZoom({ x: 0.2, y: 0.9 }, photos);
    expect(c.center).toEqual({ x: 0.2, y: 0.9 });
    c.move(1);
    c.promote();
    expect(c.zoomed).toBe(true);
    expect(c.center).toEqual({ x: 0.2, y: 0.9 });
    // As far as the photo with the most room allows, and straight back.
    c.pan(-0.5, 0.5, photos);
    expect(c.center).toEqual({ x: 0.05, y: 0.95 });
    c.pan(0.1, 0, photos);
    expect(c.center.x).toBeCloseTo(0.15);
    c.toggleZoom();
    expect(c.zoomed).toBe(false);
  });
});
