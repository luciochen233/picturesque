import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import RegroupNotice from "./RegroupNotice.svelte";

afterEach(cleanup);

function show(over = {}) {
  const props = {
    notice: null,
    error: null,
    working: false,
    onundo: vi.fn(),
    onclose: vi.fn(),
    ...over,
  };
  render(RegroupNotice, props);
  return props;
}

describe("RegroupNotice", () => {
  it("says what happened and offers to undo it", async () => {
    const { onundo, onclose } = show({ notice: "Split in two." });
    expect(screen.getByRole("status")).toHaveTextContent("Split in two.");
    await fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onundo).toHaveBeenCalledOnce();
    await fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onclose).toHaveBeenCalledOnce();
  });

  it("offers no undo for what failed", () => {
    show({ error: "The library is busy." });
    expect(screen.getByRole("status")).toHaveTextContent("busy");
    expect(screen.queryByTestId("regroup-undo")).toBeNull();
  });

  it("explains why a key did nothing, with nothing to undo", () => {
    show({ hint: "Select a photo." });
    expect(screen.getByRole("status")).toHaveTextContent("Select a photo.");
    expect(screen.queryByTestId("regroup-undo")).toBeNull();
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeVisible();
  });

  it("shows that a change is under way", () => {
    show({ working: true, notice: "Split in two." });
    expect(screen.getByRole("status")).toHaveTextContent(/^Regrouping…$/);
  });

  it("is empty otherwise", () => {
    show();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});
