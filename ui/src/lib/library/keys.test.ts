import { describe, expect, it } from "vitest";
import { fieldOf, flagForKey, typesText } from "./keys";

describe("flagForKey", () => {
  it("maps P, X and U everywhere, in either case", () => {
    for (const view of ["grid", "loupe", "compare"] as const) {
      expect(flagForKey("p", view)).toBe("pick");
      expect(flagForKey("X", view)).toBe("reject");
      expect(flagForKey("u", view)).toBe("unflagged");
    }
  });

  it("picks with ↑ and rejects with ↓ in the loupe and compare", () => {
    expect(flagForKey("ArrowUp", "loupe")).toBe("pick");
    expect(flagForKey("ArrowDown", "loupe")).toBe("reject");
    expect(flagForKey("ArrowUp", "compare")).toBe("pick");
    expect(flagForKey("ArrowDown", "compare")).toBe("reject");
  });

  it("leaves arrows to navigation in the grid", () => {
    expect(flagForKey("ArrowUp", "grid")).toBeUndefined();
    expect(flagForKey("ArrowDown", "grid")).toBeUndefined();
    expect(flagForKey("ArrowLeft", "loupe")).toBeUndefined();
  });
});

describe("fields", () => {
  function inside(html: string, selector: string): Element {
    const box = document.createElement("div");
    box.innerHTML = html;
    return box.querySelector(selector)!;
  }

  it.each<[string, string, boolean, boolean]>([
    ["<input type='search'>", "input", true, true],
    ["<input>", "input", true, true],
    ["<input type='date'>", "input", true, true],
    ["<textarea></textarea>", "textarea", true, true],
    ["<p contenteditable><b>x</b></p>", "b", true, true],
    ["<input type='checkbox'>", "input", true, false],
    ["<input type='range'>", "input", true, false],
    ["<select><option>x</option></select>", "select", true, false],
    ["<button>x</button>", "button", false, false],
  ])("%s: field in %s %s, text %s", (html, selector, field, text) => {
    const target = inside(html, selector);
    expect(fieldOf(target) !== null).toBe(field);
    expect(typesText(target)).toBe(text);
  });

  it("is none when nothing has the focus", () => {
    expect(fieldOf(window)).toBeNull();
    expect(typesText(null)).toBe(false);
  });
});
