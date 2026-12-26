import { describe, expect, it } from "vitest";
import type { PhotoGroup } from "../api";
import { groupRuns } from "./groups";
import {
  buildSections,
  cardsOf,
  computeLayout,
  neighbour,
  rowTopOf,
  seriesSegments,
  visibleRows,
} from "./layout";

const metrics = { width: 1000, minTile: 180, gap: 8, headerHeight: 40 };

describe("buildSections", () => {
  it("lays days out newest first and puts undated photos last", () => {
    const sections = buildSections(
      [
        { value: "2026-10-12", count: 3 },
        { value: "2026-10-11", count: 2 },
      ],
      7,
    );

    expect(sections).toEqual([
      { day: "2026-10-12", start: 0, count: 3 },
      { day: "2026-10-11", start: 3, count: 2 },
      { day: null, start: 5, count: 2 },
    ]);
  });

  it("has no undated section when every photo is dated", () => {
    expect(buildSections([{ value: "2026-01-01", count: 4 }], 4)).toHaveLength(
      1,
    );
  });

  it("follows the sort order", () => {
    const days = [
      { value: "2026-10-12", count: 3 },
      { value: "2026-10-11", count: 2 },
    ];
    expect(buildSections(days, 6, "captured_asc")).toEqual([
      { day: "2026-10-11", start: 0, count: 2 },
      { day: "2026-10-12", start: 2, count: 3 },
      { day: null, start: 5, count: 1 },
    ]);
    expect(buildSections(days, 6, "quality_desc")).toEqual([
      { day: null, label: "Best quality first", start: 0, count: 6 },
    ]);
    expect(buildSections([], 0, "imported_desc")).toEqual([]);
  });
});

describe("computeLayout", () => {
  it("fills the width with as many tiles as fit and wraps each day", () => {
    const layout = computeLayout(
      buildSections(
        [
          { value: "d1", count: 7 },
          { value: "d2", count: 1 },
        ],
        8,
      ),
      metrics,
    );

    // (1000 + 8) / (180 + 8) → 5 columns; tiles grow to 193.6 px.
    expect(layout.columns).toBe(5);
    expect(layout.tile).toBeCloseTo(193.6);
    expect(
      layout.rows.map((r) =>
        r.kind === "header" ? "H" : `${r.start}-${r.end}`,
      ),
    ).toEqual(["H", "0-5", "5-7", "H", "7-8"]);
    expect(layout.height).toBeCloseTo(40 * 2 + 3 * (193.6 + 8));
  });

  it("always has at least one column", () => {
    expect(
      computeLayout(buildSections([{ value: "d", count: 2 }], 2), {
        ...metrics,
        width: 50,
      }).columns,
    ).toBe(1);
  });

  it("lays out ten thousand photos quickly", () => {
    const days = Array.from({ length: 1000 }, (_, i) => ({
      value: `d${i}`,
      count: 10,
    }));
    const start = performance.now();
    const layout = computeLayout(buildSections(days, 10_000), metrics);
    const visible = visibleRows(layout.rows, layout.height / 2, 900, 400);

    expect(performance.now() - start).toBeLessThan(50);
    expect(visible.length).toBeGreaterThan(0);
    expect(visible.length).toBeLessThan(20);
  });
});

/** A run of the timeline: `count` photos of series `id` (`null`: none). */
function run(
  id: number | null,
  count: number,
  extra: Partial<PhotoGroup> = {},
): PhotoGroup {
  return {
    series_id: id,
    day: "d",
    count,
    size: count,
    likeliness: null,
    edited: false,
    start: null,
    ...extra,
  };
}

/** The layout of one day (or the given ones) with these runs, five tiles of
 * 190 px per row inside a card's padding. */
function grouped(
  groups: PhotoGroup[],
  days = [{ value: "d", count: groups.reduce((n, g) => n + g.count, 0) }],
) {
  const sections = buildSections(
    days,
    days.reduce((n, d) => n + d.count, 0),
  );
  const runs = groupRuns(groups, sections);
  if (!runs) throw new Error("the runs do not fit the days");
  return computeLayout(
    sections,
    { width: 1010, minTile: 180, gap: 10, headerHeight: 40 },
    { runs, headerHeight: 42, gap: 28, pad: 10 },
  );
}

/** Rows as text: H(eader), G(roup header), or the photos in a row. */
const shape = (layout: ReturnType<typeof grouped>) =>
  layout.rows.map((r) =>
    r.kind === "header"
      ? "H"
      : r.kind === "group"
        ? `G${r.card.run.group.series_id}`
        : `${r.start}-${r.end}${r.card ? "" : "*"}`,
  );

describe("computeLayout with series", () => {
  it("starts every series on its own line, in its own card", () => {
    const layout = grouped([run(1, 7), run(8, 3)]);

    expect(layout.columns).toBe(5);
    expect(layout.tile).toBe(190);
    expect(layout.inset).toBe(10);
    expect(shape(layout)).toEqual(["H", "G1", "0-5", "5-7", "G8", "7-10"]);
    const [first, second] = cardsOf(layout.rows);
    // Header, two rows with a gap between them, and the padding below.
    expect(first).toMatchObject({ top: 40, height: 42 + 2 * 190 + 10 + 10 });
    // A clear gap, then the next card.
    expect(second!.top).toBe(first!.top + first!.height + 28);
    expect(layout.height).toBe(second!.top + second!.height + 28);
  });

  it("knows which cards of a day follow each other directly", () => {
    const layout = grouped(
      [
        run(1, 2),
        run(3, 2),
        run(null, 1),
        run(6, 2),
        run(8, 2, { day: "e" }),
        run(10, 2, { day: "e" }),
      ],
      [
        { value: "d", count: 7 },
        { value: "e", count: 4 },
      ],
    );
    expect(
      cardsOf(layout.rows).map((c) => [
        c.run.group.series_id,
        c.above?.group.series_id ?? null,
      ]),
    ).toEqual([
      [1, null],
      [3, 1],
      [6, null],
      [8, null],
      [10, 8],
    ]);
  });

  it("lets single photos and stacked covers share rows without a card", () => {
    const layout = grouped([
      run(null, 2),
      run(3, 1, { size: 9 }),
      run(4, 1, { size: 2 }),
      run(5, 2),
      run(null, 1),
      run(6, 1),
    ]);

    expect(shape(layout)).toEqual(["H", "0-4*", "G5", "4-6", "6-8*"]);
    const [, loose, card, , after] = layout.rows;
    // The same clear gap on both sides of the card.
    expect(card!.top - (loose!.top + layout.tile)).toBe(28);
    const box = cardsOf(layout.rows)[0]!;
    expect(after!.top - (box.top + box.height)).toBe(28);
  });

  it("shows only the photos that match a filter", () => {
    const layout = grouped([run(1, 4, { size: 9 }), run(2, 1, { size: 5 })]);
    expect(shape(layout)).toEqual(["H", "G1", "0-4", "4-5*"]);
  });

  it("keeps days apart: loose photos do not cross a day header", () => {
    const layout = grouped(
      [
        run(null, 2, { day: "b" }),
        run(null, 1, { day: "a" }),
        run(9, 2, { day: "a" }),
      ],
      [
        { value: "b", count: 2 },
        { value: "a", count: 3 },
      ],
    );
    expect(shape(layout)).toEqual(["H", "0-2*", "H", "2-3*", "G9", "3-5"]);
  });

  it("draws a card once, whole, when only some of its rows are on screen", () => {
    const layout = grouped([run(1, 60), run(2, 5)]);
    const middle = visibleRows(layout.rows, 900, 400, 0);

    expect(middle.every((r) => r.kind === "tiles")).toBe(true);
    const cards = cardsOf(middle);
    expect(cards).toHaveLength(1);
    expect(cards[0]!.top).toBe(40);
    expect(cards[0]!.height).toBe(42 + 12 * 200 + 10 - 10);
  });

  it("is empty without photos", () => {
    const layout = grouped([], []);
    expect(layout.rows).toEqual([]);
    expect(layout.height).toBe(0);
  });

  it("moves up and down across headers and cards", () => {
    // Rows: 0-5, 5-7 | 7-10 | 10-12 loose.
    const layout = grouped([run(1, 7), run(2, 3), run(null, 2)]);
    const go = (from: number, to: "up" | "down") =>
      neighbour(layout.rows, from, to, 12);
    expect(go(6, "down")).toBe(8);
    expect(go(8, "up")).toBe(6);
    expect(go(9, "down")).toBe(11);
    expect(go(11, "down")).toBe(11);
    expect(go(3, "up")).toBe(3);
    expect(neighbour(layout.rows, 99, "up", 12)).toBe(99);
  });

  it("finds rows quickly among thousands of series", () => {
    const groups = Array.from({ length: 6000 }, (_, i) =>
      i % 3 === 0 ? run(null, 2) : run(i, 4),
    );
    const total = groups.reduce((n, g) => n + g.count, 0);
    const start = performance.now();
    const layout = grouped(groups);
    for (let i = 0; i < total; i += 2) {
      rowTopOf(layout.rows, i);
      neighbour(layout.rows, i, "down", total);
    }
    expect(total).toBe(20_000);
    expect(performance.now() - start).toBeLessThan(250);
    expect(rowTopOf(layout.rows, total - 1)).toBeGreaterThan(100_000);
  });
});

describe("visibleRows", () => {
  const layout = computeLayout(
    buildSections([{ value: "d", count: 50 }], 50),
    metrics,
  );

  it("returns only rows overlapping the viewport and overscan", () => {
    const rows = visibleRows(layout.rows, 1000, 500, 0);

    expect(rows.every((r) => r.top < 1500 && r.top + r.height > 1000)).toBe(
      true,
    );
    expect(rows.length).toBeGreaterThanOrEqual(2);
  });

  it("returns the first rows at the top", () => {
    expect(visibleRows(layout.rows, 0, 300, 0)[0]!.kind).toBe("header");
  });
});

describe("rowTopOf", () => {
  it("finds the row of a photo", () => {
    const layout = computeLayout(
      buildSections([{ value: "d", count: 12 }], 12),
      metrics,
    );

    expect(rowTopOf(layout.rows, 0)).toBe(40);
    expect(rowTopOf(layout.rows, 6)).toBeCloseTo(40 + 193.6 + 8);
    expect(rowTopOf(layout.rows, 99)).toBeNull();
  });
});

describe("neighbour", () => {
  // 5 columns: day one has 7 photos (rows 0-4, 5-6), day two has 8 (7-11, 12-14).
  const layout = computeLayout(
    buildSections(
      [
        { value: "d1", count: 7 },
        { value: "d2", count: 8 },
      ],
      15,
    ),
    metrics,
  );

  it("moves left and right through the list", () => {
    expect(neighbour(layout.rows, 4, "right", 15)).toBe(5);
    expect(neighbour(layout.rows, 0, "left", 15)).toBe(0);
    expect(neighbour(layout.rows, 14, "right", 15)).toBe(14);
  });

  it("moves up and down by row, keeping the column", () => {
    expect(neighbour(layout.rows, 1, "down", 15)).toBe(6);
    expect(neighbour(layout.rows, 6, "up", 15)).toBe(1);
  });

  it("crosses day headers and clamps to shorter rows", () => {
    // From the short second row of day one (5-6) down to day two's first row.
    expect(neighbour(layout.rows, 6, "down", 15)).toBe(8);
    // From column 4 of day two's first row up to the short row: its last tile.
    expect(neighbour(layout.rows, 11, "up", 15)).toBe(6);
  });

  it("stays put at the top and bottom", () => {
    expect(neighbour(layout.rows, 2, "up", 15)).toBe(2);
    expect(neighbour(layout.rows, 13, "down", 15)).toBe(13);
  });
});

describe("seriesSegments", () => {
  const series = [null, 7, 7, 7, null, 9, 9, 9, 9];
  const of = (i: number) => series[i] ?? null;

  it("frames runs of the same series", () => {
    expect(seriesSegments(0, 5, of, 100, 10)).toEqual([
      {
        seriesId: 7,
        first: 1,
        left: 110,
        width: 320,
        openStart: false,
        openEnd: false,
      },
    ]);
  });

  it("leaves edges open where a series continues on another row", () => {
    expect(seriesSegments(4, 7, of, 100, 10)).toEqual([
      {
        seriesId: 9,
        first: 5,
        left: 110,
        width: 210,
        openStart: false,
        openEnd: true,
      },
    ]);
    expect(seriesSegments(7, 9, of, 100, 10)).toEqual([
      {
        seriesId: 9,
        first: 7,
        left: 0,
        width: 210,
        openStart: true,
        openEnd: false,
      },
    ]);
  });

  it("keeps neighbouring series apart", () => {
    const touching = [1, 1, 2, 2];
    expect(
      seriesSegments(0, 4, (i) => touching[i] ?? null, 100, 10).map((s) => [
        s.seriesId,
        s.left,
        s.width,
      ]),
    ).toEqual([
      [1, 0, 210],
      [2, 220, 210],
    ]);
  });
});
