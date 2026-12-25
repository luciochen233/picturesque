import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ContextMenu from "./ContextMenu.svelte";
import { menuPoint, moveInMenu, placeMenu } from "./menu";

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

function setup() {
  const onclose = vi.fn();
  const compare = vi.fn();
  const split = vi.fn();
  render(ContextMenu, {
    x: 20,
    y: 30,
    label: "Series actions",
    items: [
      { id: "compare", label: "Compare", key: "C", run: compare },
      { id: "split", label: "Split in two", separated: true, run: split },
      { id: "reset", label: "Back", run: vi.fn() },
    ],
    onclose,
  });
  return { onclose, compare, split };
}

const press = (key: string) =>
  fireEvent.keyDown(document.activeElement ?? window, { key });

describe("placeMenu", () => {
  it.each([
    ["at the pointer", 100, 200, 1000, 100],
    ["on the other side near the edge", 900, 200, 1000, 700],
    ["inside when it fits on neither side", 150, 200, 300, 8],
    ["at the start when it is larger than the window", 50, 400, 300, 8],
  ])("opens %s", (_name, at, size, available, expected) => {
    expect(placeMenu(at, size, available)).toBe(expected);
  });
});

describe("moveInMenu", () => {
  it.each([
    ["ArrowDown", 0, 1],
    ["ArrowDown", 2, 0],
    ["ArrowUp", 0, 2],
    ["ArrowUp", 2, 1],
    ["Home", 2, 0],
    ["End", 0, 2],
    ["x", 1, null],
  ])("%s from entry %i goes to %s", (key, at, to) => {
    expect(moveInMenu(key, at, 3)).toBe(to);
  });
});

describe("menuPoint", () => {
  it("opens at the pointer, or at the focused element from the keyboard", () => {
    const button = document.createElement("button");
    button.getBoundingClientRect = () => ({ left: 40, top: 50 }) as DOMRect;
    document.body.append(button);
    let point = { x: 0, y: 0 };
    button.addEventListener("contextmenu", (e) => (point = menuPoint(e)));

    button.dispatchEvent(
      new MouseEvent("contextmenu", { clientX: 7, clientY: 9 }),
    );
    expect(point).toEqual({ x: 7, y: 9 });
    button.dispatchEvent(new MouseEvent("contextmenu"));
    expect(point).toEqual({ x: 52, y: 62 });
  });
});

describe("ContextMenu", () => {
  it("is a menu with its first entry focused", () => {
    setup();
    expect(
      screen.getByRole("menu", { name: "Series actions" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("menuitem")).toHaveLength(3);
    expect(screen.getAllByRole("separator")).toHaveLength(1);
    expect(screen.getByTestId("menu-compare")).toHaveFocus();
  });

  it("moves with the arrows and chooses with Enter", async () => {
    const { onclose, compare, split } = setup();
    await press("ArrowDown");
    expect(screen.getByTestId("menu-split")).toHaveFocus();
    await press("Enter");
    expect(split).toHaveBeenCalledOnce();
    expect(compare).not.toHaveBeenCalled();
    expect(onclose).toHaveBeenCalledOnce();
  });

  it("chooses with Space and with a click", async () => {
    const { compare, split } = setup();
    await press(" ");
    expect(compare).toHaveBeenCalledOnce();
    await fireEvent.click(screen.getByTestId("menu-split"));
    expect(split).toHaveBeenCalledOnce();
  });

  it("keeps keys from the view below", async () => {
    const below = vi.fn();
    window.addEventListener("keydown", below);
    setup();
    for (const key of ["x", "ArrowDown", "Escape"]) await press(key);
    window.removeEventListener("keydown", below);
    expect(below).not.toHaveBeenCalled();
  });

  it.each<[string, () => unknown]>([
    ["Escape", () => press("Escape")],
    ["Tab", () => press("Tab")],
    ["a press outside", () => fireEvent.pointerDown(document.body)],
    ["scrolling", () => fireEvent.scroll(document.body)],
    ["leaving the window", () => fireEvent.blur(window)],
  ])("closes on %s", async (_name, act) => {
    const { onclose, compare } = setup();
    await act();
    expect(onclose).toHaveBeenCalled();
    expect(compare).not.toHaveBeenCalled();
  });

  it("stays open for a press inside", async () => {
    const { onclose } = setup();
    await fireEvent.pointerDown(screen.getByTestId("menu-split"));
    expect(onclose).not.toHaveBeenCalled();
  });

  it("gives the focus back", () => {
    const button = document.createElement("button");
    document.body.append(button);
    button.focus();
    setup();
    expect(button).not.toHaveFocus();
    cleanup();
    expect(button).toHaveFocus();
  });
});
