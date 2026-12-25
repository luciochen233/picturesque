import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import SeriesFields from "./SeriesFields.svelte";

afterEach(cleanup);

const PROPS = {
  grouping: "smart" as const,
  tightness: 50,
  maxGap: 600,
  maxDistance: 16,
  gpsJump: 200,
  poseDeg: 25,
  viewDeg: 30,
  weights: { sharpness: 0.6, exposure: 0.3, noise: 0.1, aesthetic: 0.4 },
  autoPick: true,
  autoPickPercent: 50,
  suggestRejects: true,
};

const FIXED = [
  "series-max-gap",
  "series-max-distance",
  "series-gps-jump",
  "series-pose-deg",
  "series-view-deg",
];

describe("SeriesFields", () => {
  it("shows the slider for smart grouping, the limits for a fixed pause", async () => {
    render(SeriesFields, PROPS);
    const choice = screen.getByTestId("series-grouping");
    const slider = screen.getByTestId("series-tightness") as HTMLInputElement;
    expect(choice).toHaveValue("smart");
    expect(slider.value).toBe("50");
    expect(slider).toHaveAccessibleName("How readily a new series starts");
    for (const id of FIXED) expect(screen.queryByTestId(id)).toBeNull();
    // The limits smart grouping never crosses are told.
    expect(screen.getByText(/600 seconds .* 200 metres/)).toBeInTheDocument();

    await fireEvent.change(choice, { target: { value: "pause" } });
    expect(screen.queryByTestId("series-tightness")).toBeNull();
    for (const id of FIXED) expect(screen.getByTestId(id)).toBeVisible();
  });

  it("keeps the ranking and auto-pick fields either way", () => {
    render(SeriesFields, { ...PROPS, grouping: "pause" });
    expect(screen.getByTestId("ranking-sharpness")).toBeVisible();
    expect(screen.getByTestId("auto-pick-enabled")).toBeVisible();
  });
});
