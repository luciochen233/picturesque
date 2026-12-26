import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";
import LibraryViewSwitch from "./LibraryViewSwitch.svelte";

afterEach(cleanup);

it("names the four views and tells which one is shown", async () => {
  const onshow = vi.fn();
  render(LibraryViewSwitch, { current: "series", onshow });

  expect(
    screen.getByRole("group", { name: "Library view" }),
  ).toBeInTheDocument();
  const buttons = screen.getAllByRole("button");
  expect(buttons.map((b) => b.textContent?.trim())).toEqual([
    "Photos",
    "Series",
    "Calendar",
    "Projects",
  ]);
  expect(buttons.map((b) => b.getAttribute("aria-pressed"))).toEqual([
    "false",
    "true",
    "false",
    "false",
  ]);
  // Also pressed again: from an opened day that leads back.
  await fireEvent.click(buttons[1]!);
  await fireEvent.click(buttons[3]!);
  expect(onshow.mock.calls).toEqual([["series"], ["projects"]]);
});
