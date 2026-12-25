import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PhotoSummary } from "../api";
import Loupe from "./Loupe.svelte";
import type { LibraryStore } from "./store.svelte";

vi.mock("../api", async (original) => ({
  ...(await original<typeof import("../api")>()),
  getPhoto: () => new Promise(() => {}),
  criticStatus: () => new Promise(() => {}),
}));

afterEach(cleanup);

function open() {
  const photo = {
    id: 1,
    flag: "unflagged",
    rating: 0,
    has_raw: false,
    has_image: true,
    file_name: "a.jpg",
    series_id: null,
    best_in_series: false,
  } as PhotoSummary;
  const store = {
    photos: [photo],
    total: 1,
    ensureLoaded: async () => {},
  } as unknown as LibraryStore;
  const onclose = vi.fn();
  render(Loupe, { store, index: 0, onnavigate: vi.fn(), onclose });
  return onclose;
}

describe("Loupe", () => {
  it("has a Home button that goes back to the grid", async () => {
    const onclose = open();
    const home = screen.getByTestId("loupe-home");
    expect(home).toHaveTextContent("Home");
    await fireEvent.click(home);
    expect(onclose).toHaveBeenCalledTimes(1);
  });

  it("closes with Space, also when a button has the focus", async () => {
    const onclose = open();
    const pick = screen.getByTestId("loupe-pick");
    pick.focus();
    // `fireEvent` returns false when the default was prevented.
    expect(await fireEvent.keyDown(pick, { key: " " })).toBe(false);
    expect(onclose).toHaveBeenCalledTimes(1);
  });

  it("does not close while the key that opened it is held down", async () => {
    const onclose = open();
    expect(
      await fireEvent.keyDown(document.body, { key: " ", repeat: true }),
    ).toBe(false);
    expect(onclose).not.toHaveBeenCalled();
  });

  it("leaves form fields their keys", async () => {
    const onclose = open();
    const advance = screen.getByTestId("loupe-auto-advance");
    expect(await fireEvent.keyDown(advance, { key: " " })).toBe(true);
    expect(onclose).not.toHaveBeenCalled();
    await fireEvent.keyDown(advance, { key: "Escape" });
    expect(onclose).toHaveBeenCalledTimes(1);
  });
});
