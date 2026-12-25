import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PhotoSummary } from "../api";
import ClassicCompare from "./ClassicCompare.svelte";
import { Culling, type DecisionChange } from "./culling.svelte";

const backend = vi.hoisted(() => ({
  queryPhotos: vi.fn(),
  chooseBest: vi.fn(async () => ({})),
}));

vi.mock("../api", async (original) => ({
  ...(await original<typeof import("../api")>()),
  ...backend,
}));

const photo = (id: number) =>
  ({
    id,
    flag: "unflagged",
    rating: 0,
    has_raw: false,
    has_image: true,
    file_name: `IMG_${id}.JPG`,
    series_id: 1,
    best_in_series: false,
  }) as PhotoSummary;

const onclose = vi.fn();
const onview = vi.fn();
const setDecisions = vi.fn(async (_changes: DecisionChange[]) => []);

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

async function open(count: number, activeId: number) {
  const photos = Array.from({ length: count }, (_, k) => photo(k + 1));
  backend.queryPhotos.mockResolvedValue({ photos });
  render(ClassicCompare, {
    ids: photos.map((p) => p.id),
    activeId,
    culling: new Culling({ setDecisions }, { photos: [] }),
    onclose,
    onview,
  });
  await screen.findAllByRole("img");
}

const press = (key: string, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key, ...init });
const shown = () =>
  screen
    .getAllByTestId("classic-pane")
    .map((pane) => Number(pane.dataset.photoId));

describe("ClassicCompare", () => {
  it("shows four equal photos, or two, and stops at the ends", async () => {
    await open(6, 1);
    expect(shown()).toEqual([1, 2, 3, 4]);
    expect(screen.queryByText("Your pick")).toBeNull();
    await press("ArrowLeft");
    expect(screen.getByTestId("classic-position")).toHaveTextContent("1 / 6");
    await press("End");
    expect(shown()).toEqual([3, 4, 5, 6]);
    await press("l");
    expect(shown()).toEqual([5, 6]);
    await press("x");
    expect(setDecisions).toHaveBeenCalledWith([
      { photo_id: 6, flag: "reject" },
    ]);
  });

  it("leads home and to the other views, with the best chosen here", async () => {
    await open(3, 2);
    // Held down since it opened this view.
    await press("C", { shiftKey: true, repeat: true });
    await press("v", { repeat: true });
    await press("C", { shiftKey: true });
    expect(onview).not.toHaveBeenCalled();
    await press("v");
    expect(onview).toHaveBeenLastCalledWith("preview", 2, undefined);
    await press("b");
    await screen.findAllByRole("img");
    await press("ArrowRight");
    await press("c");
    expect(onview).toHaveBeenLastCalledWith("compare", 3, 2);

    await press("Escape");
    expect(onclose).toHaveBeenLastCalledWith(3);
    await fireEvent.click(screen.getByTestId("classic-home"));
    expect(onclose).toHaveBeenCalledTimes(2);
  });

  it("knows the photo it is on before the photos have loaded", async () => {
    backend.queryPhotos.mockReturnValue(new Promise(() => {}));
    render(ClassicCompare, {
      ids: [1, 2, 3],
      activeId: 3,
      culling: new Culling({ setDecisions }, { photos: [] }),
      onclose,
      onview,
    });
    await press("v");
    expect(onview).toHaveBeenLastCalledWith("preview", 3, undefined);
  });

  it("leaves the keys to a dialog above it", async () => {
    await open(2, 1);
    const help = document.createElement("div");
    help.setAttribute("role", "dialog");
    help.setAttribute("aria-modal", "true");
    document.body.append(help);
    await press("Escape");
    expect(onclose).not.toHaveBeenCalled();
    help.remove();
  });
});
