import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DecisionView, PhotoSummary, SeriesView } from "../api";
import Compare from "./Compare.svelte";
import { Culling, type DecisionChange } from "./culling.svelte";

const backend = vi.hoisted(() => ({
  queryPhotos: vi.fn(),
  chooseBest: vi.fn(),
}));

vi.mock("../api", async (original) => ({
  ...(await original<typeof import("../api")>()),
  ...backend,
}));

/** How each preview loads: decoded at once unless listed here. */
const loading = new Set<number>();
const broken = new Set<number>();
let waiting: (() => void)[] = [];

const idOf = (url: string) => Number(/\/(\d+)(\/\w+)?$/.exec(url)?.[1]);

function photo(id: number, over: Partial<PhotoSummary> = {}): PhotoSummary {
  return {
    id,
    flag: "unflagged",
    rating: 0,
    width: 8000,
    height: 5000,
    has_raw: false,
    has_image: true,
    file_name: `IMG_${id}.JPG`,
    series_id: 1,
    best_in_series: false,
    ...over,
  } as PhotoSummary;
}

let decisions: DecisionChange[][];
let culling: Culling;
let onclose: ReturnType<typeof vi.fn<(id: number | undefined) => void>>;
const onview = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  loading.clear();
  broken.clear();
  waiting = [];
  HTMLImageElement.prototype.decode = function (this: HTMLImageElement) {
    const id = idOf(this.src);
    if (broken.has(id)) return Promise.reject(new Error("broken"));
    if (!loading.has(id)) return Promise.resolve();
    return new Promise((resolve) => waiting.push(() => resolve()));
  };
  decisions = [];
  const decided: Record<number, DecisionView> = {};
  culling = new Culling(
    {
      setDecisions: async (changes) => {
        decisions.push(changes);
        return changes.map((c) => {
          const now = { flag: "unflagged", rating: 0, ...decided[c.photo_id] };
          return (decided[c.photo_id] = { ...now, ...c } as DecisionView);
        });
      },
    },
    { photos: [] },
  );
  onclose = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  // @ts-expect-error jsdom has no decode().
  delete HTMLImageElement.prototype.decode;
});

/** Lets loading, decoding and updates finish. */
async function settle(ms = 0) {
  await vi.advanceTimersByTimeAsync(ms);
  await tick();
}

async function open(
  photos: PhotoSummary[],
  props: { pickId?: number; activeId?: number } = {},
) {
  const ids = photos.map((p) => p.id);
  backend.queryPhotos.mockResolvedValue({
    total: photos.length,
    photos,
    next_cursor: null,
  });
  backend.chooseBest.mockImplementation(
    async (id: number, best: boolean) =>
      ({
        leaf_photo_ids: ids,
        best_photo_id: best ? id : null,
      }) as SeriesView,
  );
  render(Compare, { ids, culling, onclose, onview, ...props });
  await settle();
}

const series = (n: number) => Array.from({ length: n }, (_, k) => photo(k + 1));

const panes = () => screen.getAllByTestId("compare-pane");
const pane = (role: "pick" | "candidate") =>
  panes().find((p) => p.dataset.role === role)!;
const pickId = () => Number(pane("pick").dataset.photoId);
const candidateId = () => Number(pane("candidate").dataset.photoId);
const frames = (of: HTMLElement) => [
  ...of.querySelectorAll<HTMLElement>("[data-testid=compare-frame]"),
];
const onTop = (of: HTMLElement) =>
  frames(of).filter((f) => f.dataset.shown === "true");

async function press(key: string, init: KeyboardEventInit = {}) {
  const target = document.activeElement ?? document.body;
  const unhandled = await fireEvent.keyDown(target, { key, ...init });
  await settle();
  return !unhandled;
}

/** What a click with the mouse sends. */
async function click(element: Element) {
  await fireEvent.pointerDown(element, { button: 0 });
  await fireEvent.pointerUp(element, { button: 0 });
  await settle();
}

describe("Compare", () => {
  it("pins the pick and walks the candidates beside it", async () => {
    await open(series(4), { pickId: 2, activeId: 3 });
    expect(panes()).toHaveLength(2);
    expect(pane("pick")).toHaveTextContent("Your pick");
    expect(pane("candidate")).toHaveTextContent("Candidate");
    expect([pickId(), candidateId()]).toEqual([2, 3]);
    expect(screen.getByRole("heading")).toHaveTextContent("Series · 4 photos");
    expect(screen.getByTestId("compare-position")).toHaveTextContent("2 / 3");

    expect(await press("ArrowRight")).toBe(true);
    expect(candidateId()).toBe(4);
    // Over and over, in both directions.
    await press("ArrowRight");
    expect(candidateId()).toBe(1);
    await press("ArrowLeft");
    expect(candidateId()).toBe(4);
    await fireEvent.click(screen.getByTestId("compare-next"));
    expect(candidateId()).toBe(1);
    await fireEvent.click(screen.getByTestId("compare-previous"));
    expect(candidateId()).toBe(4);
    await press("Home");
    expect(candidateId()).toBe(1);
    await press("ArrowRight");
    expect(candidateId()).toBe(3);
    await fireEvent.click(screen.getByTestId("compare-next"));
    expect(candidateId()).toBe(4);
    expect(pickId()).toBe(2);
    // One photo on top per pane, and it is the one named.
    expect(onTop(pane("candidate")).map((f) => f.dataset.photoId)).toEqual([
      "4",
    ]);
  });

  it("goes home from the button and with Escape, which leaves zoom first", async () => {
    await open(series(3), { activeId: 3 });
    const home = screen.getByTestId("compare-home");
    expect(home).toHaveTextContent("Home");
    await fireEvent.click(home);
    expect(onclose).toHaveBeenCalledWith(3);

    await press("z");
    expect(screen.getAllByTestId("compare-zoomed")).toHaveLength(2);
    await press("Escape");
    expect(screen.queryByTestId("compare-zoomed")).toBeNull();
    expect(onclose).toHaveBeenCalledTimes(1);
    await press("Escape");
    expect(onclose).toHaveBeenCalledTimes(2);
  });

  it("opens the other views on the active photo, keeping the pick", async () => {
    await open(series(4), { pickId: 2, activeId: 3 });
    // Held down since it opened this view.
    await press("c", { repeat: true });
    await press("v", { repeat: true });
    await press("c");
    expect(onview).not.toHaveBeenCalled();
    expect(await press("v")).toBe(true);
    expect(onview).toHaveBeenLastCalledWith("preview", 3, 2);
    await press("C", { shiftKey: true });
    expect(onview).toHaveBeenLastCalledWith("classic", 3, 2);

    await press("Enter");
    await click(screen.getAllByTestId("compare-fitted")[0]!);
    await fireEvent.click(screen.getByTestId("view-preview"));
    expect(onview).toHaveBeenLastCalledWith("preview", 3, 3);
    expect(screen.getByTestId("view-compare")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("makes the candidate the pick with Enter, and moves the star", async () => {
    await open(series(4), { pickId: 1, activeId: 2 });
    // A focused button does not get the key.
    screen.getByTestId("compare-home").focus();
    expect(await press("Enter")).toBe(true);
    expect(onclose).not.toHaveBeenCalled();
    expect([pickId(), candidateId()]).toEqual([2, 3]);
    expect(backend.chooseBest.mock.calls).toEqual([[2, true]]);
    expect(pane("pick")).toHaveTextContent("Best");
    // Holding the key does not go on.
    await press("Enter", { repeat: true });
    expect(pickId()).toBe(2);

    await fireEvent.click(screen.getByTestId("compare-promote"));
    expect(pickId()).toBe(3);
    await press("Home");
    expect(candidateId()).toBe(1);
  });

  it("keeps the star out of a mixed selection, and shows errors", async () => {
    await open([photo(1), photo(2), photo(3, { series_id: 9 })], {
      activeId: 3,
    });
    expect(screen.getByRole("heading")).toHaveTextContent(
      "Selection · 3 photos",
    );
    await press("Enter");
    expect(pickId()).toBe(3);
    expect(backend.chooseBest).not.toHaveBeenCalled();

    cleanup();
    await open(series(2));
    backend.chooseBest.mockRejectedValueOnce(new Error("catalog busy"));
    await press("Enter");
    expect(screen.getByRole("alert")).toHaveTextContent("catalog busy");
  });

  it("decides on the active pane: the candidate, or the pick once clicked", async () => {
    await open(series(3), { pickId: 1 });
    expect(pane("candidate").dataset.active).toBe("true");
    await press("x");
    await press("3");
    expect(decisions).toEqual([
      [{ photo_id: 2, flag: "reject" }],
      [{ photo_id: 2, rating: 3 }],
    ]);
    expect(pane("candidate")).toHaveTextContent("Rejected");

    await click(screen.getAllByTestId("compare-fitted")[0]!);
    expect(pane("pick").dataset.active).toBe("true");
    expect(pane("candidate").dataset.active).toBe("false");
    await press("ArrowUp");
    expect(decisions.at(-1)).toEqual([{ photo_id: 1, flag: "pick" }]);
    await press("b");
    expect(backend.chooseBest).toHaveBeenCalledWith(1, true);
    await press("z", { metaKey: true });
    expect(decisions.at(-1)).toEqual([
      { photo_id: 1, flag: "unflagged", rating: 0 },
    ]);
    // Moving on hands the keys back to the candidate.
    await press("ArrowRight");
    expect(pane("candidate").dataset.active).toBe("true");
  });

  it("shows four up, filling the panes there are photos for", async () => {
    await open(series(6), { pickId: 3 });
    await press("l");
    expect(panes().map((p) => Number(p.dataset.photoId))).toEqual([3, 1, 2, 4]);
    await press("End");
    expect(panes().map((p) => Number(p.dataset.photoId))).toEqual([3, 4, 5, 6]);
    expect(panes().filter((p) => p.dataset.active === "true")).toHaveLength(1);
    await fireEvent.click(screen.getByTestId("compare-layout-duel"));
    expect(panes()).toHaveLength(2);

    cleanup();
    await open(series(3));
    await press("l");
    expect(panes()).toHaveLength(3);
    cleanup();
    await open(series(1));
    await press("l");
    expect(panes()).toHaveLength(1);
    expect(screen.getByTestId("compare-alone")).toBeInTheDocument();
    await press(" ");
    await press("Enter");
    await press("ArrowRight");
    expect(pickId()).toBe(1);
  });

  it("flips through all candidates with Space, over and over", async () => {
    await open(series(4), { pickId: 1 });
    await press("l");
    // Space plays, whatever button has the focus.
    screen.getByTestId("compare-home").focus();
    expect(await press(" ")).toBe(true);
    expect(onclose).not.toHaveBeenCalled();
    expect(screen.getByTestId("compare-flip")).toHaveTextContent("Stop");
    expect(panes()).toHaveLength(2);
    const seen = [];
    for (let k = 0; k < 4; k++) {
      await settle(125);
      seen.push(candidateId());
    }
    expect(seen).toEqual([3, 4, 2, 3]);
    expect(pickId()).toBe(1);

    await press(" ");
    await settle(1000);
    expect(panes()).toHaveLength(4);
    const active = panes().filter((p) => p.dataset.active === "true");
    expect(active.map((p) => p.dataset.photoId)).toEqual(["3"]);
    await press("l");

    // An arrow stops and steps.
    await press(" ");
    await press("ArrowRight");
    expect(candidateId()).toBe(4);
    await settle(1000);
    expect(candidateId()).toBe(4);
  });

  it("never flips to a photo that is not decoded, and reuses its images", async () => {
    loading.add(3);
    broken.add(4);
    await open(series(5), { pickId: 1 });
    await press(" ");
    const images = () => [...pane("candidate").querySelectorAll("img.preview")];
    const before = images();
    await settle(3000);
    expect(candidateId()).toBe(2);

    loading.clear();
    waiting.forEach((done) => done());
    await settle();
    expect(candidateId()).toBe(3);
    expect(onTop(pane("candidate"))[0]!.dataset.ready).toBe("true");
    // The broken photo is left out.
    await settle(125);
    expect(candidateId()).toBe(5);
    await settle(1000);
    expect(images()).toEqual(before);
  });

  it("stops flipping before it decides, so the photo decided on stays", async () => {
    await open(series(5), { pickId: 1 });
    await press(" ");
    await settle(125);
    expect(candidateId()).toBe(3);
    await press("x");
    expect(decisions).toEqual([[{ photo_id: 3, flag: "reject" }]]);
    await settle(1000);
    expect(candidateId()).toBe(3);
  });

  it("changes the speed with the slider and brackets", async () => {
    await open(series(3));
    const slider = screen.getByTestId<HTMLInputElement>("compare-speed");
    expect(screen.getByTestId("compare-rate")).toHaveTextContent("8 fps");
    await press("]");
    expect(slider.value).toBe("9");
    await fireEvent.pointerDown(slider);
    slider.focus();
    await fireEvent.input(slider, { target: { value: "5" } });
    await fireEvent.change(slider);
    expect(screen.getByTestId("compare-rate")).toHaveTextContent("5 fps");
    // The arrows belong to the photos again.
    expect(slider).not.toHaveFocus();
    await press("ArrowRight");
    expect(candidateId()).toBe(3);
    expect(slider.value).toBe("5");
  });

  it("chooses the candidate from the filmstrip", async () => {
    await open(series(200), { pickId: 1 });
    const strip = screen.getAllByTestId("compare-strip-photo");
    expect(strip.length).toBeLessThan(40);
    expect(strip[0]).toHaveTextContent("Your pick");
    expect(strip[1]).toHaveAttribute("aria-current", "true");
    await fireEvent.click(strip[4]!);
    expect(candidateId()).toBe(5);
    // The pick stays the pick: a click makes it the active pane.
    await fireEvent.click(strip[0]!);
    expect(pickId()).toBe(1);
    expect(pane("pick").dataset.active).toBe("true");
  });

  it("loads full images only while zoomed and still", async () => {
    await open(series(4), { pickId: 1 });
    const full = () =>
      screen
        .queryAllByTestId("compare-full")
        .map((img) => idOf((img as HTMLImageElement).src));
    await press("z");
    await settle(200);
    expect(full()).toEqual([1, 2]);
    await press("ArrowRight");
    expect(full()).toEqual([1]);
    await settle(200);
    expect(full()).toEqual([1, 3]);
    await press(" ");
    await settle(500);
    expect(full()).toEqual([1]);
    await press("z");
    await settle(200);
    expect(full()).toEqual([]);
  });

  it("says so when a photo cannot be shown", async () => {
    broken.add(2);
    await open(series(3), { pickId: 1 });
    expect(pane("candidate")).toHaveTextContent("This photo can't be shown.");
    await press("ArrowRight");
    expect(pane("candidate")).not.toHaveTextContent("can't be shown");
  });
});
