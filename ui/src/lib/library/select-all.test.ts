import { afterEach, describe, expect, it, vi } from "vitest";
import { onSelectAll } from "./select-all";

const fire = (type: string, target: EventTarget = document.body) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};

describe("onSelectAll", () => {
  let stop = () => {};
  afterEach(() => {
    stop();
    document.body.replaceChildren();
  });

  it("takes the place of selecting the page's text", () => {
    const act = vi.fn(() => true);
    stop = onSelectAll(act);
    expect(fire("selectstart").defaultPrevented).toBe(true);
    expect(act).toHaveBeenCalledOnce();
  });

  it("leaves the text to the page when it is not used", () => {
    stop = onSelectAll(() => false);
    expect(fire("selectstart").defaultPrevented).toBe(false);
  });

  it("ignores selections made with the pointer or inside an element", () => {
    const act = vi.fn(() => true);
    stop = onSelectAll(act);
    const text = document.body.appendChild(document.createElement("p"));
    fire("selectstart", text);
    fire("pointerdown");
    fire("selectstart");
    expect(act).not.toHaveBeenCalled();
    fire("pointerup");
    fire("selectstart");
    expect(act).toHaveBeenCalledOnce();
  });

  it("stops", () => {
    const act = vi.fn(() => true);
    onSelectAll(act)();
    expect(fire("selectstart").defaultPrevented).toBe(false);
    expect(act).not.toHaveBeenCalled();
  });
});
