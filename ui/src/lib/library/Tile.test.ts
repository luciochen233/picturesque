import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import type { PhotoSummary } from "../api";
import Tile from "./Tile.svelte";
import badgesSource from "./TileBadges.svelte?raw";
import framesSource from "./SeriesFrames.svelte?raw";
import headerSource from "./GroupHeader.svelte?raw";
import tileSource from "./Tile.svelte?raw";

afterEach(cleanup);

function photo(over: Partial<PhotoSummary> = {}): PhotoSummary {
  return {
    id: 1,
    captured_at: null,
    day: null,
    camera: null,
    lens: null,
    city: null,
    country: null,
    flag: "unflagged",
    rating: 0,
    width: null,
    height: null,
    has_raw: false,
    has_image: true,
    file_name: "a.jpg",
    series_id: null,
    best_in_series: false,
    series_size: 1,
    leaf_id: null,
    leaf_size: 0,
    stack_size: 0,
    subject: null,
    pose: null,
    view: null,
    settings_tag: null,
    quality: null,
    aesthetic: null,
    eyes_closed: null,
    faces: 0,
    keeper: false,
    suggested_reject: null,
    ...over,
  };
}

function ring(p: PhotoSummary): string | null {
  render(Tile, {
    photo: p,
    size: 200,
    selected: false,
    focused: false,
    onclick: () => {},
    ondblclick: () => {},
  });
  return screen.queryByTestId("tile-ring")?.getAttribute("data-ring") ?? null;
}

describe("Tile ring", () => {
  it("rings picks green", () => {
    expect(ring(photo({ flag: "pick" }))).toBe("pick");
  });

  it("rings auto-picked photos light green", () => {
    expect(ring(photo({ keeper: true }))).toBe("auto");
  });

  it("does not ring a decided photo as auto-picked", () => {
    expect(ring(photo({ keeper: true, flag: "reject" }))).toBeNull();
    expect(ring(photo({ keeper: true, flag: "pick" }))).toBe("pick");
  });

  it("leaves other photos without a ring", () => {
    expect(ring(photo())).toBeNull();
  });
});

describe("Tile suggested reject", () => {
  function badge(p: PhotoSummary): HTMLElement | null {
    render(Tile, {
      photo: p,
      size: 200,
      selected: false,
      focused: false,
      onclick: () => {},
      ondblclick: () => {},
    });
    return screen.queryByTestId("tile-suggested-reject");
  }

  it("marks an undecided suggested reject with its reason", () => {
    const b = badge(photo({ suggested_reject: "blurred" }));
    expect(b).not.toBeNull();
    expect(b?.getAttribute("title")).toMatch(/much blurrier/);
  });

  it("hides the suggestion once the photo is decided", () => {
    expect(
      badge(photo({ suggested_reject: "duplicate", flag: "pick" })),
    ).toBeNull();
  });
});

describe("Tile in a series", () => {
  function show(p: PhotoSummary, props = {}) {
    render(Tile, {
      photo: p,
      size: 200,
      selected: false,
      focused: false,
      onclick: () => {},
      ondblclick: () => {},
      ...props,
    });
  }

  it("labels the best photo, in words too", () => {
    show(photo({ series_id: 1, best_in_series: true }));
    expect(screen.getByTestId("best-mark")).toHaveTextContent("Best");
    cleanup();
    show(photo({ series_id: 1 }));
    expect(screen.queryByTestId("best-mark")).toBeNull();
  });

  it("counts what is behind it, and offers the whole series", () => {
    show(photo({ series_id: 1 }), {
      stack: { count: 4, of: 4, total: 9, expanded: false },
    });
    const stack = screen.getByTestId("stack-toggle");
    expect(stack).toHaveTextContent(/^4$/);
    expect(stack).toHaveAccessibleName("Show all 9 photos of this series");
  });

  it("says how many of a stack match the filters", () => {
    show(photo({ series_id: 1 }), {
      stack: { count: 3, of: 17, total: 17, expanded: false },
    });
    const stack = screen.getByTestId("stack-toggle");
    expect(stack).toHaveTextContent(/^3 of 17$/);
    expect(stack).toHaveAccessibleName(
      "Show every photo of this series that matches the filters",
    );
  });
});

describe("Tile styles", () => {
  // WebKitGTK repaints every filtered tile on any change; with thousands of
  // photos the app froze and ran out of memory (#192).
  it.each([
    ["Tile", tileSource],
    ["TileBadges", badgesSource],
    ["SeriesFrames", framesSource],
    ["GroupHeader", headerSource],
  ])("use no CSS filters in %s", (_name, source) => {
    const style = source.slice(source.indexOf("<style>"));
    expect(style).not.toMatch(/(^|[^-])filter\s*:/m);
    expect(style).not.toMatch(/backdrop-filter\s*:/);
  });
});
