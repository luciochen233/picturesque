import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PhotoGroup } from "../api";
import GroupHeader from "./GroupHeader.svelte";
import type { SeriesCut } from "./series-cut.svelte";

afterEach(cleanup);

function setup(over: Partial<PhotoGroup> = {}, props = {}) {
  const calls = {
    onselect: vi.fn(),
    oncompare: vi.fn(),
    onmenu: vi.fn(),
  };
  const cut = {
    blocked: vi.fn((): string | null => null),
    split: vi.fn(async () => {}),
    aimed: false,
  };
  render(GroupHeader, {
    group: {
      series_id: 1,
      day: "2026-10-12",
      count: 9,
      size: 9,
      likeliness: 0.874,
      edited: false,
      start: "2026-10-12T14:03:22",
      ...over,
    },
    selected: false,
    cut: cut as unknown as SeriesCut,
    ...calls,
    ...props,
  });
  return { ...calls, cut };
}

describe("GroupHeader", () => {
  it("says how many photos, when, and how likely they belong together", () => {
    setup();
    expect(screen.getByTestId("group-title")).toHaveTextContent(
      "Series · 9 photos",
    );
    expect(screen.getByTestId("group-time")).toHaveTextContent(/:03/);
    const likeliness = screen.getByTestId("group-likeliness");
    // In words too, never by color alone, and with an explanation.
    expect(likeliness).toHaveTextContent("87% Very likely");
    expect(likeliness).toHaveAttribute(
      "title",
      expect.stringMatching(/belong together.*87%/),
    );
    const meter = screen.getByRole("meter", { name: "Likeliness" });
    expect(meter).toHaveAttribute("aria-valuenow", "87");
    expect(meter).toHaveAttribute("aria-valuetext", "87%, Very likely");
    expect(screen.queryByTestId("group-edited")).toBeNull();
  });

  it("counts what a filter leaves", () => {
    setup({ count: 4 });
    expect(screen.getByTestId("group-title")).toHaveTextContent(
      "Series · 4 of 9 photos",
    );
  });

  it("marks series grouped by hand, and copes without a rating or time", () => {
    setup({ edited: true, likeliness: null, start: null });
    expect(screen.getByTestId("group-edited")).toHaveTextContent(
      "Grouped by you",
    );
    expect(screen.queryByTestId("group-likeliness")).toBeNull();
    expect(screen.queryByTestId("group-time")).toBeNull();
  });

  it("selects the series with a click anywhere but on its actions", async () => {
    const { onselect, oncompare, cut } = setup();
    await fireEvent.click(screen.getByTestId("group-title"));
    await fireEvent.click(screen.getByTestId("group-likeliness"), {
      metaKey: true,
    });
    expect(onselect).toHaveBeenCalledTimes(2);
    expect(onselect.mock.lastCall![0].metaKey).toBe(true);

    await fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    await fireEvent.click(screen.getByRole("button", { name: "Split" }));
    expect(oncompare).toHaveBeenCalledOnce();
    expect(cut.split).toHaveBeenCalledOnce();
    // The button is about the photos of this series only.
    expect(cut.blocked).toHaveBeenCalledWith(1);
    expect(onselect).toHaveBeenCalledTimes(2);
  });

  it("opens the menu below its button", async () => {
    const { onmenu, onselect } = setup();
    const more = screen.getByRole("button", { name: /more actions/i });
    more.getBoundingClientRect = () => ({ left: 300, bottom: 80 }) as DOMRect;
    await fireEvent.click(more);
    expect(onmenu).toHaveBeenCalledWith({ x: 300, y: 84 });
    expect(onselect).not.toHaveBeenCalled();
  });

  it("keeps its actions' names when there is only room for icons", () => {
    setup({ edited: true }, { narrow: true, expanded: true, onstack: vi.fn() });
    for (const name of ["Stack", "Compare", "Split"])
      expect(screen.getByRole("button", { name })).toHaveTextContent(/^$/);
    cleanup();
    setup({ count: 3 }, { narrow: true, expanded: false, onstack: vi.fn() });
    expect(
      screen.getByRole("button", { name: "Show all 9" }),
    ).toHaveTextContent(/^$/);
    cleanup();
    setup({ edited: true }, { narrow: true });
    // What says what the series is stays in words.
    expect(screen.getByTestId("group-title")).toHaveTextContent(
      "Series · 9 photos",
    );
    expect(screen.getByTestId("group-edited")).toHaveAttribute(
      "title",
      expect.stringMatching(/\w/),
    );
  });

  it("shows stacked photos and stacks them again", async () => {
    const onstack = vi.fn();
    setup({ count: 3 }, { onstack, expanded: false });
    const stack = screen.getByTestId("group-stack");
    expect(stack).toHaveTextContent("Show all 9");
    expect(stack).toHaveAttribute("aria-expanded", "false");
    await fireEvent.click(stack);
    expect(onstack).toHaveBeenCalledOnce();
    cleanup();

    setup({}, { onstack, expanded: true });
    expect(screen.getByTestId("group-stack")).toHaveTextContent("Stack");
  });
});
