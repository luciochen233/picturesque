import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PhotoRule, ProjectView } from "../api";
import { toDraft, toRule, type DraftRule } from "./photo-rule";
import { RuleChoices } from "./rule-choices.svelte";
import RuleEditor from "./RuleEditor.svelte";

afterEach(cleanup);

const camera = (label: string) => ({
  value: { key: { make: "", model: label }, label },
  count: 1,
});

/** The editor, with the changes it asks for applied as its parent does. */
async function setup(saved: PhotoRule = { any: [] }) {
  const choices = new RuleChoices({
    photoFacets: async () => ({
      cameras: [camera("Nikon Z 8"), camera("Apple iPhone 15")],
      lenses: [{ value: "50mm f/1.8", count: 1 }],
    }),
    projects: async () => [
      { id: 7, name: "Lofoten", suggested: false } as ProjectView,
      { id: 8, name: "Guessed", suggested: true } as ProjectView,
    ],
  });
  await choices.load();
  let rule = toDraft(saved);
  const count = vi.fn(async (_: PhotoRule) => ({ photos: 12, total: 15 }));
  const onchange = (next: DraftRule) => {
    rule = next;
    void view.rerender({ rule: next });
  };
  const view = render(RuleEditor, {
    rule,
    onchange,
    label: "Photos for Amateur",
    choices,
    count,
  });
  return { count, now: () => toRule(rule) };
}

const click = (testid: string) => fireEvent.click(screen.getByTestId(testid));

describe("RuleEditor", () => {
  it("turns all photos into picked ones with a click, and back", async () => {
    const { now, count } = await setup();
    expect(await screen.findByText("12 of 15 photos")).toBeInTheDocument();
    await click("rule-add-picked");
    expect(now()).toEqual({
      any: [{ all: [{ kind: "flag", flag: "picked" }] }],
    });
    // The keyboard is on the new condition.
    await vi.waitFor(() =>
      expect(screen.getByTestId("rule-flag")).toHaveFocus(),
    );
    await vi.waitFor(() => expect(count).toHaveBeenLastCalledWith(now()));

    await click("rule-remove");
    expect(now()).toEqual({ any: [] });
    await vi.waitFor(() =>
      expect(screen.getByTestId("rule-add-picked")).toHaveFocus(),
    );
  });

  it("builds groups of conditions without naming and/or logic", async () => {
    const { now } = await setup();
    await click("rule-add-picked");
    await click("rule-add-group");
    expect(screen.getByTestId("rule-count")).toHaveTextContent(
      "Finish this to see how many photos it is.",
    );
    expect(screen.queryByTestId("rule-add-group")).toBeNull();
    await click("rule-add-camera-iPhone");
    // Conditions of the same photo stay folded until asked for.
    await fireEvent.click(screen.getAllByTestId("rule-narrow")[1]!);
    await click("rule-add-wide");
    expect(now()).toEqual({
      any: [
        { all: [{ kind: "flag", flag: "picked" }] },
        {
          all: [
            { kind: "camera", name: "iPhone" },
            { kind: "setting", setting: "focal_length", max: 50 },
          ],
        },
      ],
    });
    expect(
      screen.getByRole("group", { name: "Photos that are all of these:" }),
    ).toBeVisible();
    expect(screen.getByText("or")).toBeVisible();
    expect(screen.getByText(/As the lens says it/)).toBeVisible();
    await click("rule-clear");
    expect(now()).toEqual({ any: [] });
  });

  it("asks for a missing value before it counts", async () => {
    const { now, count } = await setup();
    await click("rule-more");
    await click("rule-add-focal_length");
    count.mockClear();
    expect(now()).toBeNull();
    const value = screen.getByTestId("rule-value");
    expect(value).toHaveAccessibleDescription("Enter a value, for example 50.");
    await fireEvent.input(value, { target: { value: "24" } });
    await fireEvent.change(screen.getByTestId("rule-span"), {
      target: { value: "between" },
    });
    expect(now()).toBeNull();
    await fireEvent.input(screen.getByTestId("rule-to"), {
      target: { value: "wide" },
    });
    expect(screen.getByTestId("rule-problem")).toHaveTextContent(
      "Write a number, for example 50.",
    );
    await fireEvent.input(screen.getByTestId("rule-to"), {
      target: { value: "70 mm" },
    });
    expect(screen.queryByTestId("rule-problem")).toBeNull();
    expect(now()).toEqual({
      any: [
        {
          all: [{ kind: "setting", setting: "focal_length", min: 24, max: 70 }],
        },
      ],
    });
    expect(await screen.findByText("12 of 15 photos")).toBeInTheDocument();
    expect(count).toHaveBeenCalledExactlyOnceWith(now());
  });

  it("takes a camera of the library, or part of a name", async () => {
    const { now } = await setup();
    const name = () => now()?.any[0]?.all[0];
    await click("rule-more");
    await click("rule-add-camera");
    const list = screen.getByTestId("rule-name-choice");
    await fireEvent.change(list, { target: { value: "Nikon Z 8" } });
    expect(name()).toEqual({ kind: "camera", name: "Nikon Z 8" });

    await fireEvent.change(list, { target: { value: "\u0000" } });
    const typed = screen.getByTestId("rule-name");
    expect(typed).toHaveValue("Nikon Z 8");
    await vi.waitFor(() => expect(typed).toHaveFocus());
    await fireEvent.input(typed, { target: { value: "Z8" } });
    // The app finds it in "Nikon Z 8".
    expect(screen.queryByTestId("rule-name-hint")).toBeNull();
    expect(name()).toEqual({ kind: "camera", name: "Z8" });
    await fireEvent.input(typed, { target: { value: "Z9" } });
    expect(screen.getByTestId("rule-name-hint")).toHaveTextContent(
      "No camera in your library has this in its name.",
    );
    expect(name()).toEqual({ kind: "camera", name: "Z9" });
  });

  it("shows a saved rule in its fields", async () => {
    await setup({
      any: [
        {
          all: [
            { kind: "rating", min: 4 },
            { kind: "format", format: "raw" },
            { kind: "lens", name: "50mm" },
            { kind: "setting", setting: "shutter", max: 1 / 250 },
            { kind: "project", id: 7 },
          ],
        },
        { all: [{ kind: "project", id: 9 }] },
      ],
    });
    expect(screen.getByTestId("rule-rating")).toHaveDisplayValue(
      "4 stars or more",
    );
    expect(screen.getByTestId("rule-format")).toHaveDisplayValue("RAW");
    expect(screen.getByTestId("rule-name")).toHaveValue("50mm");
    expect(screen.getByTestId("rule-value")).toHaveValue("1/250");
    expect(screen.getByTestId("rule-span")).toHaveDisplayValue("or faster");
    const [known, gone] = screen.getAllByTestId("rule-project");
    expect(known).toHaveDisplayValue("Lofoten");
    expect(gone).toHaveDisplayValue("In a deleted project");
    // Suggestions come and go.
    expect(known).toHaveTextContent("Lofoten");
    expect(known).not.toHaveTextContent("Guessed");
  });

  it("offers no more groups than a rule may have", async () => {
    await setup({
      any: Array.from({ length: 20 }, () => ({ all: [{ kind: "best" }] })),
    });
    expect(screen.queryByTestId("rule-add-group")).toBeNull();
  });
});
