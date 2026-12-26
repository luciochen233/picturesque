import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CriticPreset, CritiqueView, LibraryInsights } from "../api";
import InsightsView from "./InsightsView.svelte";

const EMPTY: LibraryInsights = {
  style: "amateur",
  styles: [],
  highest: [],
  lowest: [],
  critiques: 0,
  with_issues: 0,
  min_critiques: 10,
  half_life_days: 365,
  as_of: null,
  mean_rating: null,
  weighted_rating: null,
  issues: [],
  trend: [],
  trend_slope: null,
  habits: [],
  advice: [],
};

const FULL: LibraryInsights = {
  ...EMPTY,
  styles: [{ style: "amateur", critiques: 40 }],
  highest: [
    { photo_id: 21, rating: 9.25, summary: "Quiet morning light." },
    { photo_id: 22, rating: 8, summary: "" },
  ],
  lowest: [{ photo_id: 31, rating: 2, summary: "Nothing is sharp." }],
  critiques: 40,
  with_issues: 38,
  as_of: "2026-10-01",
  mean_rating: 5.2,
  weighted_rating: 5.8,
  issues: [
    {
      issue: "noise",
      count: 20,
      share: 0.5,
      weighted_share: 0.62,
      examples: [7, 9],
    },
    {
      issue: "focus",
      count: 8,
      share: 0.2,
      weighted_share: 0.1,
      examples: [3],
    },
  ],
  trend: [
    { quarter: "2026-Q1", critiques: 10, mean_rating: 4.5 },
    { quarter: "2026-Q2", critiques: 15, mean_rating: 5.5 },
    { quarter: "2026-Q3", critiques: 15, mean_rating: 6.5 },
  ],
  trend_slope: 2.0,
  habits: [
    {
      issue: "noise",
      setting: "iso",
      label: "ISO above 3200",
      critiques: 12,
      share: 0.75,
      baseline: 0.4,
      lift: 1.875,
    },
  ],
  advice: [
    {
      issue: "overexposed",
      title: "You tend to overexpose",
      text: "Dial in about -2/3 EV of exposure compensation.",
      evidence: "Named in 31% of your recent critiques (12 photos)",
      examples: [4, 5],
    },
  ],
};

/** The same photos judged by how much they are worth keeping. */
const BACKUP: LibraryInsights = {
  ...EMPTY,
  style: "backup",
  styles: [
    { style: "amateur", critiques: 40 },
    { style: "backup", critiques: 12 },
  ],
  highest: [{ photo_id: 41, rating: 10, summary: "Grandmother laughing." }],
  lowest: [{ photo_id: 51, rating: 0, summary: "The inside of a pocket." }],
  critiques: 12,
  mean_rating: 4,
  weighted_rating: 0,
  trend: [{ quarter: "2026-Q1", critiques: 12, mean_rating: 0 }],
};

const show = (insights: LibraryInsights, extra = {}) =>
  render(InsightsView, {
    props: {
      load: () => Promise.resolve(insights),
      visible: true,
      imageSrc: (id: number, size: string) => `/${size}/${id}.jpg`,
      ...extra,
    },
  });

afterEach(() => cleanup());

describe("InsightsView", () => {
  it("explains that there are no critiques yet and opens the settings", async () => {
    const onsettings = vi.fn();
    show(EMPTY, { onsettings });
    expect(await screen.findByTestId("insights-empty")).toHaveTextContent(
      "No critiques yet",
    );
    await fireEvent.click(
      screen.getByRole("button", { name: "Open settings" }),
    );
    expect(onsettings).toHaveBeenCalled();
  });

  it("does not load while hidden", () => {
    const load = vi.fn(() => Promise.resolve(EMPTY));
    render(InsightsView, { props: { load, visible: false } });
    expect(load).not.toHaveBeenCalled();
  });

  it("shows problems, examples, habits and the trend", async () => {
    show(FULL);
    const noise = await screen.findByTestId("insights-issue-noise");
    expect(noise).toHaveTextContent("Noise");
    expect(noise).toHaveTextContent("62%");
    expect(
      noise.querySelectorAll("[data-testid=insights-example]"),
    ).toHaveLength(2);
    expect(noise.querySelector("img")).toHaveAttribute("src", "/grid/7.jpg");
    expect(screen.getByTestId("insights-issue-focus")).toBeVisible();
    expect(screen.getByTestId("insights-habit")).toHaveTextContent(
      "Noise shows up 1.9× as often at ISO above 3200",
    );
    expect(screen.getByTestId("insights-rating")).toHaveTextContent("5.8");
    expect(screen.getByTestId("insights-slope")).toHaveTextContent(
      "rising by about 2.0 points a year",
    );
    expect(screen.queryByTestId("insights-few")).toBeNull();
  });

  it("leads with advice: what to do, the evidence and examples", async () => {
    show(FULL);
    const advice = await screen.findByTestId("insights-advice-overexposed");
    expect(advice).toHaveTextContent("You tend to overexpose");
    expect(advice).toHaveTextContent("-2/3 EV");
    expect(advice).toHaveTextContent("31% of your recent critiques");
    expect(advice.querySelectorAll("img")).toHaveLength(2);
    // Before the list of recurring problems.
    const sections = screen.getByTestId("insights").querySelectorAll("section");
    expect(sections[0]).toHaveAttribute("data-testid", "insights-advice");
  });

  it("shows no advice section when there is none", async () => {
    show({ ...FULL, advice: [] });
    await screen.findByTestId("insights-issue-noise");
    expect(screen.queryByTestId("insights-advice")).toBeNull();
  });

  it("says when there are few critiques or no problem categories", async () => {
    show({ ...FULL, critiques: 4, with_issues: 0, issues: [], habits: [] });
    expect(await screen.findByTestId("insights-few")).toHaveTextContent(
      "Based on 4 critiques",
    );
    expect(screen.getByTestId("insights-no-issues")).toBeVisible();
  });

  it("says so when no critique names a problem", async () => {
    show({ ...FULL, with_issues: 38, issues: [], habits: [] });
    expect(await screen.findByTestId("insights-none")).toBeVisible();
  });

  it("keeps the newest load when an older one finishes last", async () => {
    let resolveOld!: (i: LibraryInsights) => void;
    const old = new Promise<LibraryInsights>((r) => (resolveOld = r));
    const load = vi
      .fn()
      .mockReturnValueOnce(old)
      .mockReturnValueOnce(Promise.resolve(FULL));
    const view = render(InsightsView, { props: { load, visible: true } });
    await view.rerender({ load, visible: false });
    await view.rerender({ load, visible: true });
    expect(await screen.findByTestId("insights-rating")).toHaveTextContent(
      "5.8",
    );
    resolveOld(EMPTY);
    await Promise.resolve();
    expect(screen.getByTestId("insights-rating")).toHaveTextContent("5.8");
    expect(screen.queryByTestId("insights-empty")).toBeNull();
  });

  it("shows a load failure", async () => {
    render(InsightsView, {
      props: { load: () => Promise.reject(new Error("boom")), visible: true },
    });
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("boom"),
    );
  });

  it("shows the highest and lowest rated photos with their rating", async () => {
    show(FULL);
    const highest = await screen.findByTestId("insights-highest");
    expect(highest).toHaveTextContent("Highest rated");
    expect(
      within(highest)
        .getAllByTestId("insights-example")
        .map((e) => [e.dataset.photoId, e.textContent?.trim()]),
    ).toEqual([
      ["21", "9.3"],
      ["22", "8.0"],
    ]);
    const lowest = screen.getByTestId("insights-lowest");
    expect(lowest).toHaveTextContent(/Lowest rated\s*2\.0/);
  });

  it("leaves out the rows without photos", async () => {
    show({ ...FULL, highest: [], lowest: [] });
    await screen.findByTestId("insights-issue-noise");
    expect(screen.queryByTestId("insights-highest")).toBeNull();
    expect(screen.queryByTestId("insights-lowest")).toBeNull();
  });
});

describe("the style of the insights", () => {
  const both = [
    { style: "amateur" as const, critiques: 40 },
    { style: "backup" as const, critiques: 12 },
  ];
  const styles = () =>
    screen.queryAllByRole("radio").map((e) => e.textContent?.trim());
  const checked = () =>
    screen.getByRole("radio", { checked: true }).textContent?.trim();

  it("has no switch while there is one style", async () => {
    show(FULL);
    await screen.findByTestId("insights-highest");
    expect(styles()).toEqual([]);
  });

  it("switches between the styles, and keeps the choice", async () => {
    const load = vi.fn((style?: CriticPreset) =>
      Promise.resolve(style === "backup" ? BACKUP : { ...FULL, styles: both }),
    );
    const view = render(InsightsView, { props: { load, visible: true } });
    await screen.findByTestId("insights-issue-noise");
    // The main style, which the backend knows.
    expect(load).toHaveBeenLastCalledWith(undefined);
    expect(styles()).toEqual(["Amateur", "Backup-worthy"]);
    expect(checked()).toBe("Amateur");

    await fireEvent.click(screen.getByTestId("insights-style-backup"));
    expect(checked()).toBe("Backup-worthy");
    expect(load).toHaveBeenLastCalledWith("backup");
    await waitFor(() =>
      expect(screen.getByTestId("insights-lowest")).toHaveTextContent(
        "Could go",
      ),
    );

    // Leaving the tab and coming back.
    await view.rerender({ load, visible: false });
    await view.rerender({ load, visible: true });
    expect(load).toHaveBeenCalledTimes(3);
    expect(load).toHaveBeenLastCalledWith("backup");
    expect(checked()).toBe("Backup-worthy");
  });

  it("judges backups from 0 to 10, without problems", async () => {
    show(BACKUP);
    const keep = await screen.findByTestId("insights-highest");
    expect(keep).toHaveTextContent(/Definitely keep\s*10\.0/);
    expect(screen.getByTestId("insights-lowest")).toHaveTextContent(
      /Could go\s*0\.0/,
    );
    expect(screen.getByTestId("insights-rating")).toHaveTextContent("0.0 / 10");
    expect(screen.getByTestId("insights")).toHaveTextContent(/From 0 .* to 10/);
    expect(screen.getByTestId("insights-trend")).toHaveTextContent("0.0");
    expect(screen.queryByTestId("insights-no-issues")).toBeNull();
    expect(screen.queryByText("Recurring problems")).toBeNull();
  });

  it("still offers the others when this style has no critiques", async () => {
    show({ ...EMPTY, style: "beginner", styles: both });
    expect(await screen.findByTestId("insights-empty")).toHaveTextContent(
      "“Beginner” style",
    );
    expect(styles()).toEqual(["Amateur", "Beginner", "Backup-worthy"]);
    expect(checked()).toBe("Beginner");
  });

  it("can go back to a style that works after one that fails", async () => {
    const load = vi.fn((style?: CriticPreset) =>
      style === "backup"
        ? Promise.reject(new Error("boom"))
        : Promise.resolve({ ...FULL, styles: both }),
    );
    render(InsightsView, { props: { load, visible: true } });
    await fireEvent.click(await screen.findByTestId("insights-style-backup"));
    expect(await screen.findByRole("alert")).toHaveTextContent("boom");
    await fireEvent.click(screen.getByTestId("insights-style-amateur"));
    expect(await screen.findByTestId("insights-highest")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("an enlarged photo", () => {
  /** The thumbnail of a photo in a row. */
  const thumb = async (row: string, id: number) => {
    const all = within(await screen.findByTestId(row));
    return all
      .getAllByTestId("insights-example")
      .find((e) => e.dataset.photoId === String(id))!;
  };
  const dialog = () => screen.queryByRole("dialog");
  const image = () => screen.getByTestId("insights-photo-image");
  const enlarged = () => image().querySelector("img")?.getAttribute("src");
  const press = (key: string, more = {}) =>
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key,
      ...more,
    });

  it("opens from every kind of row, as large as there is", async () => {
    show(FULL);
    for (const [row, id, name] of [
      ["insights-advice-overexposed", 5, "Overexposed"],
      ["insights-issue-noise", 9, "Noise"],
      ["insights-lowest", 31, "Lowest rated"],
    ] as const) {
      await fireEvent.click(await thumb(row, id));
      expect(dialog()).toHaveAccessibleName(`Enlarged photo: ${name}`);
      expect(enlarged()).toBe(`/preview/${id}.jpg`);
      await press("Escape");
      expect(dialog()).toBeNull();
    }
  });

  it("goes to the photo in the library with a second click", async () => {
    const onphoto = vi.fn();
    show(FULL, { onphoto });
    await fireEvent.click(await thumb("insights-issue-noise", 9));
    expect(onphoto).not.toHaveBeenCalled();
    await fireEvent.click(image());
    expect(onphoto).toHaveBeenLastCalledWith(9);
    expect(dialog()).toBeNull();

    await fireEvent.click(await thumb("insights-highest", 22));
    await fireEvent.click(
      screen.getByRole("button", { name: "Show in library" }),
    );
    expect(onphoto).toHaveBeenLastCalledWith(22);
    expect(onphoto).toHaveBeenCalledTimes(2);
    expect(dialog()).toBeNull();
  });

  it("goes through the row it was opened from, around its ends", async () => {
    const onphoto = vi.fn();
    show(FULL, { onphoto });
    await fireEvent.click(await thumb("insights-issue-noise", 7));
    const position = () =>
      screen.getByTestId("insights-photo-position").textContent;
    expect(position()).toBe("1 / 2");
    await press("ArrowRight");
    expect([enlarged(), position()]).toEqual(["/preview/9.jpg", "2 / 2"]);
    await press("ArrowRight");
    expect(enlarged()).toBe("/preview/7.jpg");
    await press("ArrowLeft");
    expect(enlarged()).toBe("/preview/9.jpg");
    await fireEvent.click(screen.getByTestId("insights-photo-previous"));
    expect(enlarged()).toBe("/preview/7.jpg");
    await fireEvent.click(screen.getByTestId("insights-photo-next"));
    await fireEvent.click(image());
    expect(onphoto).toHaveBeenCalledWith(9);
  });

  it("has nothing to go to in a row of one", async () => {
    show(FULL);
    await fireEvent.click(await thumb("insights-issue-focus", 3));
    expect(screen.queryByTestId("insights-photo-next")).toBeNull();
    await press("ArrowRight");
    expect(enlarged()).toBe("/preview/3.jpg");
  });

  it("says what is known of the photo", async () => {
    const critique = (style: CriticPreset, rating: number, summary: string) =>
      ({ style, rating, summary }) as CritiqueView;
    const critiques = vi.fn((id: number) =>
      id === 7
        ? Promise.resolve([
            critique("backup", 9, "Worth keeping."),
            critique("amateur", 3, "Grainy."),
          ])
        : Promise.reject(new Error("busy")),
    );
    show(FULL, { critiques });
    await fireEvent.click(await thumb("insights-highest", 21));
    expect(dialog()).toHaveTextContent("9.3 / 10");
    expect(dialog()).toHaveTextContent("Quiet morning light.");
    // Known already.
    expect(critiques).not.toHaveBeenCalled();
    await press("Escape");

    // In the style of the page, not another one.
    await fireEvent.click(await thumb("insights-issue-noise", 7));
    await waitFor(() => expect(dialog()).toHaveTextContent("3.0 / 10"));
    expect(dialog()).toHaveTextContent("Grainy.");
    expect(dialog()).not.toHaveTextContent("Worth keeping.");
    await press("ArrowRight");
    expect(dialog()).not.toHaveTextContent("Grainy.");
    expect(screen.queryByTestId("insights-photo-rating")).toBeNull();
    expect(enlarged()).toBe("/preview/9.jpg");
  });

  it("closes with its button and a click beside the photo only", async () => {
    show(FULL);
    const open = async () =>
      fireEvent.click(await thumb("insights-highest", 21));
    await open();
    await fireEvent.click(screen.getByText("Quiet morning light."));
    expect(dialog()).not.toBeNull();
    // The second click of a double click on the thumbnail.
    await fireEvent.click(dialog()!, { detail: 2 });
    expect(dialog()).not.toBeNull();
    await fireEvent.click(image().parentElement!);
    expect(dialog()).toBeNull();
    await open();
    await fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(dialog()).toBeNull();
  });

  it("takes the focus, keeps it and gives it back", async () => {
    show(FULL);
    const from = await thumb("insights-highest", 22);
    await fireEvent.click(from);
    expect(image()).toHaveFocus();
    const stops = [...dialog()!.querySelectorAll("button")];
    for (const stop of [...stops.slice(1), stops[0]]) {
      await press("Tab");
      expect(stop).toHaveFocus();
    }
    await press("Tab", { shiftKey: true });
    expect(stops.at(-1)).toHaveFocus();
    await press("ArrowLeft");
    await press("Escape");
    expect(from).toHaveFocus();
  });

  it("does not go on to the library while Enter is held down", async () => {
    show(FULL);
    await fireEvent.click(await thumb("insights-highest", 21));
    // `fireEvent` returns false when the default was prevented.
    expect(await press("Enter", { repeat: true })).toBe(false);
    expect(await press("Enter")).toBe(true);
  });

  it("leaves the keys to a dialog above it", async () => {
    show(FULL);
    await fireEvent.click(await thumb("insights-highest", 21));
    const help = document.createElement("div");
    help.setAttribute("role", "dialog");
    help.setAttribute("aria-modal", "true");
    document.body.append(help);
    await press("Escape");
    await press("ArrowRight");
    help.remove();
    expect(enlarged()).toBe("/preview/21.jpg");
  });

  it("says when the photo cannot be shown", async () => {
    show(FULL);
    await fireEvent.click(await thumb("insights-highest", 21));
    await fireEvent.error(image().querySelector("img")!);
    expect(image()).toHaveTextContent("This photo can't be shown.");
    await press("ArrowRight");
    expect(enlarged()).toBe("/preview/22.jpg");
  });
});
