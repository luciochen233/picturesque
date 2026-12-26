import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Settings, SettingsUpdate } from "../api";
import SettingsPanel from "./SettingsPanel.svelte";

const SETTINGS: Settings = {
  language: "en",
  library_root: "/photos",
  path_template: "{name}.{ext}",
  sidecar_naming: "file_extension",
  series: {
    grouping: "smart",
    tightness: 50,
    max_gap_seconds: 30,
    max_distance: 16,
    group_gap_seconds: 600,
    gps_jump_m: 200,
    pose_max_deg: 25,
    view_max_yaw_deg: 30,
  },
  ranking: { sharpness: 0.6, exposure: 0.3, noise: 0.1, aesthetic: 0.4 },
  ai: { provider: "auto", pose: true },
  import: { rescan_minutes: 5 },
  auto_pick: { enabled: true, min_quality: 0.5, suggest_rejects: true },
  taste: { personal_weight: 0.5, shared: true },
  critic: {
    enabled: true,
    backend: "builtin",
    server: "http://127.0.0.1:11434/v1",
    model: "qwen3-vl:4b",
    preset: "professional",
    rubric: null,
    background: true,
    styles: [
      { style: "professional", run: true, photos: { any: [] } },
      { style: "amateur", run: false, photos: { any: [] } },
      { style: "beginner", run: false, photos: { any: [] } },
      { style: "backup", run: false, photos: { any: [] } },
    ],
    language: null,
    translate_existing: false,
    intensity: "gentle",
    score_weight: 0.25,
    potential_weight: 0.15,
  },
  idle: { minutes: 15, critic: true, analysis: false, keep_awake: true },
  onboarding: { tour_done: true },
  open_folder: null,
  recent_folders: [],
  labels: { pick: "green", auto_pick: "yellow" },
  delete_after_copy: "verified",
  delete_after_import: "never",
  pair_view: "image",
};

const updateSettings = vi.fn(async (update: SettingsUpdate) => ({
  ...SETTINGS,
  ...update,
}));

vi.mock("../api", async (original) => {
  const never = () => new Promise(() => {});
  return {
    ...(await original<typeof import("../api")>()),
    getSettings: async () => SETTINGS,
    updateSettings: (update: SettingsUpdate) => updateSettings(update),
    templatePresets: async () => [],
    previewTemplate: never,
    aiStatus: never,
    tasteStatus: never,
    criticStatus: never,
    listModels: async () => [],
    onAppEvent: () => () => {},
    photoFacets: async () => ({ cameras: [], lenses: [] }),
    projects: async () => [],
    countRulePhotos: async () => ({ photos: 1, total: 2 }),
  };
});

afterEach(cleanup);

describe("SettingsPanel", () => {
  it("saves the critique styles, once their photo rules are finished", async () => {
    render(SettingsPanel, {});
    await fireEvent.click(await screen.findByTestId("critic-run-backup"));
    const save = screen.getByTestId("save-settings");
    expect(save).toBeEnabled();

    await fireEvent.click(screen.getByTestId("critic-choose-backup"));
    await fireEvent.click(screen.getByTestId("rule-more"));
    await fireEvent.click(screen.getByTestId("rule-add-focal_length"));
    expect(save).toBeDisabled();
    expect(screen.getByTestId("settings-unfinished")).toHaveTextContent(
      "Finish choosing the photos for Backup-worthy before saving.",
    );

    await fireEvent.input(screen.getByTestId("rule-value"), {
      target: { value: "50" },
    });
    expect(screen.queryByTestId("settings-unfinished")).toBeNull();
    await fireEvent.click(save);
    expect(updateSettings).toHaveBeenCalledExactlyOnceWith({
      critic: {
        ...SETTINGS.critic,
        styles: [
          ...SETTINGS.critic.styles.slice(0, 3),
          {
            style: "backup",
            run: true,
            photos: {
              any: [
                {
                  all: [{ kind: "setting", setting: "focal_length", max: 50 }],
                },
              ],
            },
          },
        ],
      },
    });
    // Saved: the form agrees with the settings again.
    expect(await screen.findByText("Saved.")).toBeInTheDocument();
    expect(save).toBeDisabled();
    expect(screen.getByTestId("critic-photos-backup")).toHaveTextContent(
      "Photos: 50 mm or wider",
    );
  });
});
