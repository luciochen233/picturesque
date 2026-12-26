import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  BackgroundCritiqueStatus,
  CriticPreset,
  CriticStatus,
  StyleProgress,
} from "../api";
import { validPercent } from "../settings/percent";
import CriticFields from "./CriticFields.svelte";
import { styleDrafts } from "./styles";

vi.mock("../api", async (original) => ({
  ...(await original<typeof import("../api")>()),
  photoFacets: async () => ({ cameras: [], lenses: [] }),
  projects: async () => [],
  countRulePhotos: async () => ({ photos: 12, total: 15 }),
}));

afterEach(cleanup);

const STATUS: CriticStatus = {
  enabled: true,
  backend: "server",
  server: "http://127.0.0.1:11434/v1",
  local: true,
  reachable: true,
  models: ["llava:7b"],
  model: "llava:7b",
  model_installed: true,
  problem: null,
  suggested: [
    {
      name: "qwen3-vl:4b",
      size: 3_300_000_000,
      license: "Apache-2.0",
      license_url: "https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct",
      note: "Recommended.",
    },
  ],
  default_rubric: "- Composition",
};

const progressOf = (style: CriticPreset, total: number): StyleProgress => ({
  style,
  critiqued: 120,
  stale: 0,
  missing: total - 120,
  total,
});

/** Every style, of which these run, for every photo. */
const running = (...run: CriticPreset[]) =>
  styleDrafts(run.map((style) => ({ style, run: true, photos: { any: [] } })));

const PROGRESS: BackgroundCritiqueStatus = {
  enabled: true,
  running: false,
  paused: null,
  run_now: false,
  critiqued: 120,
  stale: 0,
  missing: 880,
  failed: 0,
  total: 1000,
  styles: [progressOf("amateur", 1000)],
  seconds_per_photo: 15,
  seconds_left: 13_200,
};

function setup(props: Partial<Record<string, unknown>> = {}) {
  const oncheck = vi.fn();
  render(CriticFields, {
    enabled: true,
    backend: "server",
    server: "http://127.0.0.1:11434/v1",
    model: "llava:7b",
    preset: "amateur",
    rubric: "",
    background: true,
    styles: running("amateur"),
    language: "",
    translateExisting: false,
    intensity: "gentle",
    scorePercent: 25,
    potentialPercent: 15,
    progress: PROGRESS,
    status: STATUS,
    oncheck,
    unsaved: false,
    ...props,
  });
  return oncheck;
}

describe("CriticFields background critique", () => {
  it("shows its options only while critiques are on", () => {
    setup({ enabled: false });
    expect(screen.queryByTestId("critic-background")).toBeNull();
    cleanup();
    setup();
    expect(screen.getByTestId("critic-background")).toBeChecked();
    expect(screen.getByTestId("critic-intensity")).toHaveValue("gentle");
  });

  it("flags an empty or out-of-range percentage", async () => {
    setup();
    const input = screen.getByTestId("critic-score-weight");
    expect(screen.queryByTestId("critic-score-weight-error")).toBeNull();
    await fireEvent.input(input, { target: { value: "" } });
    expect(screen.getByTestId("critic-score-weight-error")).toHaveTextContent(
      "Enter a percentage from 0 to 100.",
    );
    await fireEvent.input(input, { target: { value: "40" } });
    expect(screen.queryByTestId("critic-score-weight-error")).toBeNull();
    await fireEvent.input(input, { target: { value: "101" } });
    expect(screen.getByTestId("critic-score-weight-error")).toBeVisible();
    await fireEvent.input(input, { target: { value: "12.5" } });
    expect(screen.getByTestId("critic-score-weight-error")).toBeVisible();
  });

  it("validates whole percentages from 0 to 100", () => {
    expect(validPercent(0)).toBe(true);
    expect(validPercent(100)).toBe(true);
    expect(validPercent(null)).toBe(false);
    expect(validPercent(Number.NaN)).toBe(false);
    expect(validPercent(-1)).toBe(false);
    expect(validPercent(101)).toBe(false);
  });

  it("hides the intensity while the background critic is off", () => {
    setup({ background: false });
    expect(screen.queryByTestId("critic-intensity")).toBeNull();
    expect(screen.queryByTestId("critic-progress")).toBeNull();
  });

  it("shows progress with the time left", () => {
    setup();
    expect(screen.getByTestId("critic-progress")).toHaveTextContent(
      "120 of 1,000 critiques written. about 4 h left.",
    );
    // With one style, its progress is the whole.
    expect(screen.queryByTestId("critic-style-progress")).toBeNull();
  });

  it("shows progress per style when more than one runs", () => {
    setup({
      styles: running("amateur", "backup"),
      progress: {
        ...PROGRESS,
        styles: [progressOf("amateur", 1000), progressOf("backup", 200)],
      },
    });
    const styles = screen.getByTestId("critic-style-progress");
    expect(styles).toHaveTextContent("Amateur: 120 of 1,000");
    expect(styles).toHaveTextContent("Backup-worthy: 120 of 200");
  });

  it("says when styles wait for the switch, or none is set to run", async () => {
    setup({ background: false, styles: running("amateur", "backup") });
    expect(screen.getByTestId("critic-styles-wait")).toHaveTextContent(
      "the 2 styles set to run below wait until you turn this on",
    );
    await fireEvent.click(screen.getByTestId("critic-background"));
    expect(screen.queryByTestId("critic-styles-wait")).toBeNull();
    expect(screen.queryByTestId("critic-no-style")).toBeNull();
    cleanup();

    setup({ styles: running() });
    expect(screen.getByTestId("critic-no-style")).toHaveTextContent(
      "No style is set to run, so nothing is critiqued.",
    );
    cleanup();
    // Off, and nothing would run anyway: nothing to explain.
    setup({ background: false, styles: running() });
    expect(screen.queryByTestId("critic-styles-wait")).toBeNull();
    expect(screen.queryByTestId("critic-no-style")).toBeNull();
  });

  it("shows stale critiques and that it is running", () => {
    setup({ progress: { ...PROGRESS, stale: 30, running: true } });
    const text = screen.getByTestId("critic-progress");
    expect(text).toHaveTextContent("30 to redo with the new model or rubric.");
    expect(text).toHaveTextContent("Critiquing now");
  });

  it("shows why it waits", () => {
    setup({ progress: { ...PROGRESS, paused: { kind: "battery" } } });
    expect(screen.getByTestId("critic-progress")).toHaveTextContent(
      "Paused: the computer runs on battery.",
    );
  });

  it("says when done", () => {
    setup({
      progress: {
        ...PROGRESS,
        missing: 0,
        critiqued: 1000,
        seconds_left: 0,
      },
    });
    expect(screen.getByTestId("critic-progress")).toHaveTextContent("Done");
  });

  it("asks to save instead of showing progress", () => {
    setup({ unsaved: true });
    expect(screen.getByTestId("critic-progress")).toHaveTextContent(
      "Save to use these settings.",
    );
  });

  it("edits the score weight as a percent", async () => {
    setup({ scorePercent: 25 });
    const input = screen.getByTestId("critic-score-weight");
    expect(input).toHaveValue(25);
    await fireEvent.input(input, { target: { value: "40" } });
    expect(input).toHaveValue(40);
  });

  it("edits the RAW potential weight as a percent and flags bad values", async () => {
    setup({ potentialPercent: 15 });
    const input = screen.getByTestId("critic-potential-weight");
    expect(input).toHaveValue(15);
    expect(screen.queryByTestId("critic-potential-weight-error")).toBeNull();
    await fireEvent.input(input, { target: { value: "30" } });
    expect(input).toHaveValue(30);
    await fireEvent.input(input, { target: { value: "150" } });
    expect(screen.getByTestId("critic-potential-weight-error")).toBeVisible();
  });
});

describe("CriticFields", () => {
  it("hides the details while off", () => {
    setup({ enabled: false });
    expect(screen.queryByTestId("critic-server")).toBeNull();
  });

  it("offers suggested models with their license", async () => {
    setup();
    expect(screen.getByTestId("critic-suggested")).toHaveTextContent(
      "qwen3-vl:4b · 3.3 GB · Apache-2.0 · Recommended.",
    );
    await fireEvent.click(screen.getByRole("button", { name: "qwen3-vl:4b" }));
    expect(screen.getByTestId("critic-model")).toHaveValue("qwen3-vl:4b");
    expect(screen.getByTestId("critic-status")).toHaveTextContent(
      "Ready: llava:7b is installed.",
    );
  });

  it("warns when photos would leave this computer", () => {
    setup({ server: "https://api.example.com/v1" });
    expect(screen.getByTestId("critic-remote")).toBeVisible();
    cleanup();
    setup({ server: "http://[::1]:8080/v1" });
    expect(screen.queryByTestId("critic-remote")).toBeNull();
  });

  it("shows the default rubric and restores it", async () => {
    setup({ rubric: "Only the light." });
    expect(screen.getByTestId("critic-rubric")).toHaveAttribute(
      "placeholder",
      "- Composition",
    );
    await fireEvent.click(screen.getByTestId("critic-rubric-default"));
    expect(screen.getByTestId("critic-rubric")).toHaveValue("");
  });

  it("says what is wrong and checks again", async () => {
    const oncheck = setup({
      status: { ...STATUS, reachable: false, problem: "Install Ollama." },
    });
    expect(screen.getByTestId("critic-status")).toHaveTextContent(
      "Install Ollama.",
    );
    await fireEvent.click(screen.getByTestId("critic-check"));
    expect(oncheck).toHaveBeenCalled();
    cleanup();
    setup({ unsaved: true });
    expect(screen.getByTestId("critic-status")).toHaveTextContent(
      "Save to use these settings.",
    );
    expect(screen.queryByTestId("critic-check")).toBeNull();
  });

  it("needs no server for the built-in critic", () => {
    setup({
      backend: "builtin",
      status: {
        ...STATUS,
        backend: "builtin",
        model: "Qwen3-VL 4B (built-in)",
        models: [],
      },
    });
    expect(screen.getByTestId("critic-builtin")).toBeChecked();
    expect(screen.queryByTestId("critic-server")).toBeNull();
    expect(screen.queryByTestId("critic-suggested")).toBeNull();
    expect(screen.getByTestId("critic-rubric")).toBeVisible();
    expect(screen.getByTestId("critic-status")).toHaveTextContent(
      "Ready: the built-in critic runs on this computer.",
    );
  });

  it("switches to a server", async () => {
    setup({ backend: "builtin" });
    await fireEvent.click(screen.getByTestId("critic-use-server"));
    expect(screen.getByTestId("critic-server")).toBeVisible();
  });
});

describe("CriticFields critique styles", () => {
  it("lists every style with its photos, and switches them one by one", async () => {
    setup({
      styles: styleDrafts([
        { style: "professional", run: true, photos: { any: [] } },
        {
          style: "backup",
          run: false,
          photos: {
            any: [
              { all: [{ kind: "flag", flag: "picked" }] },
              {
                all: [
                  { kind: "camera", name: "iPhone" },
                  { kind: "setting", setting: "focal_length", max: 50 },
                ],
              },
            ],
          },
        },
      ]),
    });
    expect(screen.getByTestId("critic-photos-professional")).toHaveTextContent(
      "Photos: All photos",
    );
    expect(screen.getByTestId("critic-photos-backup")).toHaveTextContent(
      "Photos: Picked, or iPhone and 50 mm or wider",
    );
    const backup = screen.getByRole("switch", {
      name: "Run in the background: Backup-worthy",
    });
    expect(backup).not.toBeChecked();
    expect(backup).toHaveAccessibleDescription(/keep/);
    await fireEvent.click(backup);
    expect(backup).toBeChecked();
    expect(screen.getByTestId("critic-run-professional")).toBeChecked();
    expect(screen.getByTestId("critic-run-amateur")).not.toBeChecked();
  });

  it("opens the photos of one style at a time", async () => {
    setup();
    const amateur = screen.getByTestId("critic-choose-amateur");
    expect(amateur).toHaveAttribute("aria-expanded", "false");
    await fireEvent.click(amateur);
    expect(
      screen.getByRole("group", { name: "Photos for Amateur" }),
    ).toBeVisible();
    await fireEvent.click(screen.getByTestId("critic-choose-backup"));
    expect(screen.getAllByTestId("rule-editor")).toHaveLength(1);
    expect(amateur).toHaveAttribute("aria-expanded", "false");
    await fireEvent.click(screen.getByTestId("rule-add-picked"));
    expect(screen.getByTestId("critic-photos-backup")).toHaveTextContent(
      "Photos: Picked",
    );
    expect(screen.getByTestId("critic-photos-amateur")).toHaveTextContent(
      "Photos: All photos",
    );
    await fireEvent.click(screen.getByTestId("critic-choose-backup"));
    expect(screen.queryByTestId("rule-editor")).toBeNull();
  });

  it("says what an unfinished rule needs, also when it is closed", async () => {
    setup();
    await fireEvent.click(screen.getByTestId("critic-choose-amateur"));
    await fireEvent.click(screen.getByTestId("rule-more"));
    await fireEvent.click(screen.getByTestId("rule-add-camera"));
    await fireEvent.click(screen.getByTestId("critic-choose-amateur"));
    expect(screen.getByTestId("critic-photos-amateur")).toHaveTextContent(
      "Photos: not finished. Choose a camera or type part of its name.",
    );
  });

  it("lets one quality style count in the score, never Backup-worthy", async () => {
    setup({ preset: "professional" });
    expect(screen.getByTestId("critic-preset-professional")).toBeChecked();
    expect(screen.queryByTestId("critic-preset-backup")).toBeNull();
    // Only Amateur runs.
    expect(screen.getByTestId("critic-main-waits")).toHaveTextContent(
      "Professional does not run in the background",
    );
    await fireEvent.click(screen.getByTestId("critic-preset-amateur"));
    expect(screen.getByTestId("critic-preset-amateur")).toBeChecked();
    expect(screen.getByTestId("critic-preset-professional")).not.toBeChecked();
    expect(screen.queryByTestId("critic-main-waits")).toBeNull();
  });

  it("hides the styles while critiques are off", () => {
    setup({ enabled: false });
    expect(screen.queryByTestId("critic-preset-amateur")).toBeNull();
    expect(screen.queryByTestId("critic-style-amateur")).toBeNull();
  });

  it("writes in the language of the app unless another is chosen", async () => {
    setup();
    const language = screen.getByTestId<HTMLSelectElement>("critic-language");
    expect(language).toHaveValue("");
    expect(language.options[0]).toHaveTextContent(
      "the language of the app (English)",
    );
    expect([...language.options].map((o) => o.value)).toContain("zh-Hans");
    expect(screen.getByTestId("critic-translate")).not.toBeChecked();
  });

  it("translates existing critiques only in the background", () => {
    setup({ background: false });
    expect(screen.getByTestId("critic-language")).toBeVisible();
    expect(screen.queryByTestId("critic-translate")).toBeNull();
  });
});
