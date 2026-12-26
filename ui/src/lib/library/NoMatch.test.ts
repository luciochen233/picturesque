import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import { Filters } from "./filters.svelte";
import NoMatch from "./NoMatch.svelte";

afterEach(cleanup);

function show(set: (f: Filters) => void) {
  const filters = new Filters(null);
  set(filters);
  render(NoMatch, { filters, opened: false });
  return screen.getByTestId("no-match").textContent?.trim();
}
const hint = () => screen.queryByTestId("no-match-hint");

describe("NoMatch", () => {
  it("says that a search is not for file names", () => {
    expect(show((f) => (f.search = "3123"))).toBe("No photos match “3123”.");
    expect(hint()).toHaveTextContent("not at file names");
  });

  it("does not blame the search alone when there are other filters", () => {
    const text = show((f) => {
      f.search = "black dog";
      f.people = "one";
    });
    expect(text).toBe(
      "No photos match “black dog” together with the other filters.",
    );
  });

  it("says nothing of a search without one", () => {
    expect(show((f) => (f.minRating = 5))).toBe(
      "No photos match these filters.",
    );
    expect(hint()).toBeNull();
  });
});
