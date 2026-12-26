import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Calendar } from "./calendar.svelte";
import DayBar from "./DayBar.svelte";

afterEach(cleanup);

async function setup(day: string, load = true) {
  const calendar = new Calendar({
    calendarDays: async () => [
      { day: "2026-12-12", photos: 42, series: 5, cover_id: 1 },
      { day: "2026-08-20", photos: 1, series: 0, cover_id: 2 },
    ],
  });
  if (load) await calendar.load({});
  const calls = { onsections: vi.fn(), onback: vi.fn(), onopen: vi.fn() };
  render(DayBar, { calendar, day, sections: true, ...calls });
  return calls;
}

describe("DayBar", () => {
  it("says which day it is and what it holds", async () => {
    await setup("2026-12-12");
    expect(screen.getByTestId("day-title")).toHaveTextContent(
      "Saturday, December 12, 2026",
    );
    expect(screen.getByTestId("day-counts")).toHaveTextContent(
      "42 photos · 5 series",
    );
    cleanup();
    await setup("2026-08-20");
    expect(screen.getByTestId("day-counts")).toHaveTextContent(/^1 photo$/);
  });

  it("goes to the days with photos before and after, and back", async () => {
    const { onopen, onback } = await setup("2026-12-12");
    const previous = screen.getByTestId("day-previous");
    expect(previous).toHaveAttribute(
      "title",
      "Previous day with photos: Thursday, August 20, 2026, 1 photo",
    );
    await fireEvent.click(previous);
    expect(onopen).toHaveBeenCalledWith("2026-08-20");
    expect(screen.getByTestId("day-next")).toBeDisabled();
    await fireEvent.click(screen.getByRole("button", { name: "Calendar" }));
    expect(onback).toHaveBeenCalledOnce();
  });

  it("finds the days around one that the filters left empty", async () => {
    const { onopen } = await setup("2026-10-01");
    expect(screen.getByTestId("day-counts")).toHaveTextContent("0 photos");
    await fireEvent.click(screen.getByTestId("day-next"));
    expect(onopen).toHaveBeenCalledWith("2026-12-12");
  });

  it("switches series in sections on and off", async () => {
    const { onsections } = await setup("2026-12-12");
    const toggle = screen.getByRole("button", { name: "Series in sections" });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    await fireEvent.click(toggle);
    expect(onsections).toHaveBeenCalledWith(false);
  });

  it("counts nothing before the days are known", async () => {
    await setup("2026-12-12", false);
    expect(screen.queryByTestId("day-counts")).toBeNull();
    expect(screen.getByTestId("day-previous")).toBeDisabled();
  });
});
