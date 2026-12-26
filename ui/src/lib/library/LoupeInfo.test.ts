import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";
import type { CriticStatus, PhotoSummary, Settings } from "../api";
import LoupeInfo from "./LoupeInfo.svelte";

const critiquePhoto = vi.fn((..._: unknown[]) => new Promise(() => {}));

vi.mock("../api", async (original) => ({
  ...(await original<typeof import("../api")>()),
  getSettings: async () =>
    ({ critic: { preset: "beginner" } }) as unknown as Settings,
  getCritiques: async () => [],
  critiquePhoto: (...args: unknown[]) => critiquePhoto(...args),
}));

afterEach(cleanup);

it("asks for a critique in the main style of the settings", async () => {
  render(LoupeInfo, {
    photo: { id: 4, has_raw: false, has_image: true } as PhotoSummary,
    detail: null,
    detailError: null,
    critic: { enabled: true, model: "m", problem: null } as CriticStatus,
    libraryFolder: null,
  });
  await vi.waitFor(() =>
    expect(screen.getByTestId("critique-style")).toHaveValue("beginner"),
  );
  await fireEvent.click(screen.getByTestId("critique-run"));
  expect(critiquePhoto).toHaveBeenCalledExactlyOnceWith(4, "beginner", false);
});
