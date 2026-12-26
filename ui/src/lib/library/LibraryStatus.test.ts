import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import type { ComponentProps } from "svelte";
import LibraryStatus from "./LibraryStatus.svelte";

afterEach(cleanup);

function show(waiting_for_models: string[]) {
  const status = { ai_unavailable: null, waiting_for_models };
  render(LibraryStatus, {
    analysis: { status },
    sidecars: { label: null },
    series: { error: null, note: null },
    culling: { error: null, canUndo: false, canRedo: false },
  } as unknown as ComponentProps<typeof LibraryStatus>);
  return screen.queryByTestId("analysis-needs-models");
}

describe("LibraryStatus", () => {
  it("asks for no model when nothing waits for one", () => {
    expect(show([])).toBeNull();
  });

  it("names the analysis when a single one waits", () => {
    expect(show(["people and poses"])).toHaveTextContent(
      "AI model needed for people and poses",
    );
  });

  it("sums up when several wait, and names them in the tooltip", () => {
    const note = show(["AI scores and similar photos", "people and poses"]);
    expect(note).toHaveTextContent("AI analysis needs models");
    expect(note?.title).toContain("people and poses");
  });
});
