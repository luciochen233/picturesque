import { describe, expect, it } from "vitest";
import { compareAction, fieldTakes, type KeyPress } from "./compare-keys";

function press(key: string, over: Partial<KeyPress> = {}): KeyPress {
  return {
    key,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    ...over,
  };
}

describe("compareAction", () => {
  it.each([
    ["ArrowLeft", {}, { type: "step", delta: -1 }],
    ["ArrowRight", { repeat: true }, { type: "step", delta: 1 }],
    ["Home", {}, { type: "first" }],
    ["End", {}, { type: "last" }],
    [" ", {}, { type: "flip" }],
    [" ", { repeat: true }, { type: "none" }],
    ["Enter", {}, { type: "promote" }],
    ["Enter", { repeat: true }, { type: "none" }],
    ["Escape", {}, { type: "close" }],
    ["l", {}, { type: "layout" }],
    ["Z", { shiftKey: true }, { type: "zoom" }],
    ["b", {}, { type: "best" }],
    ["v", {}, { type: "view", view: "preview" }],
    ["c", {}, { type: "view", view: "compare" }],
    ["C", { shiftKey: true }, { type: "view", view: "classic" }],
    ["v", { repeat: true }, { type: "none" }],
    ["z", { metaKey: true }, { type: "undo" }],
    ["z", { metaKey: true, shiftKey: true }, { type: "redo" }],
    ["y", { ctrlKey: true }, { type: "redo" }],
    ["[", {}, { type: "speed", delta: -1 }],
    ["]", { altKey: true }, { type: "speed", delta: 1 }],
    ["p", {}, { type: "flag", flag: "pick" }],
    ["ArrowDown", {}, { type: "flag", flag: "reject" }],
    ["u", {}, { type: "flag", flag: "unflagged" }],
    ["4", {}, { type: "rate", rating: 4 }],
    ["6", {}, undefined],
    ["Tab", {}, undefined],
    ["c", { metaKey: true }, undefined],
    ["p", { altKey: true }, undefined],
  ] as const)("%s %o", (key, over, action) => {
    expect(compareAction(press(key, over), false)).toEqual(action);
  });

  it("pans with Shift+arrows only while zoomed", () => {
    const right = press("ArrowRight", { shiftKey: true });
    expect(compareAction(right, true)).toEqual({ type: "pan", dx: 0.1, dy: 0 });
    expect(compareAction(right, false)).toEqual({ type: "step", delta: 1 });
    expect(compareAction(press("ArrowUp"), true)).toEqual({
      type: "flag",
      flag: "pick",
    });
  });
});

describe("fieldTakes", () => {
  function field(html: string): Element {
    const div = document.createElement("div");
    div.innerHTML = html;
    return div.firstElementChild!;
  }

  it("leaves a text field its keys and other fields those that change them", () => {
    const text = field('<input type="text">');
    const slider = field('<input type="range">');
    for (const key of [" ", "Enter", "p", "ArrowLeft"])
      expect(fieldTakes(text, key)).toBe(true);
    expect(fieldTakes(slider, "ArrowLeft")).toBe(true);
    expect(fieldTakes(slider, "End")).toBe(true);
    expect(fieldTakes(slider, " ")).toBe(false);
    expect(fieldTakes(slider, "p")).toBe(false);
    const checkbox = field('<input type="checkbox">');
    expect(fieldTakes(checkbox, " ")).toBe(true);
    expect(fieldTakes(checkbox, "Escape")).toBe(false);
    expect(fieldTakes(field("<button></button>"), " ")).toBe(false);
    expect(fieldTakes(window, " ")).toBe(false);
  });
});
