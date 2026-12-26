import { describe, expect, it } from "vitest";
import type { Settings, SettingsUpdate } from "../api";
import {
  draftOf,
  emptyRange,
  withCondition,
  withoutCondition,
} from "../ai/photo-rule";
import { SettingsForm } from "./settings-form.svelte";

const SAVED: Settings = {
  language: "en",
  library_root: "/photos",
  path_template: "{year}/{date}/{name}.{ext}",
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
    enabled: false,
    backend: "builtin",
    server: "http://127.0.0.1:11434/v1",
    model: "qwen3-vl:4b",
    preset: "amateur",
    rubric: null,
    background: false,
    styles: [
      { style: "professional", run: false, photos: { any: [] } },
      { style: "amateur", run: true, photos: { any: [] } },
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
  onboarding: { tour_done: false },
  open_folder: null,
  recent_folders: [],
  labels: { pick: "green", auto_pick: "yellow" },
  delete_after_copy: "verified",
  delete_after_import: "never",
  pair_view: "image",
};

function loaded(): SettingsForm {
  const form = new SettingsForm();
  form.load(SAVED);
  return form;
}

describe("SettingsForm", () => {
  it("is not dirty before anything is loaded or edited", () => {
    const form = new SettingsForm();
    expect(form.dirty).toBe(false);
    expect(form.update()).toEqual({});

    form.load(SAVED);
    expect(form.dirty).toBe(false);
    expect(form.valid).toBe(true);
    expect(form.update()).toEqual({});
    expect(form.autoPickPercent).toBe(50);
    expect(form.critic.rubric).toBe("");
  });

  it.each<[string, (f: SettingsForm) => void, SettingsUpdate]>([
    [
      "library folder, trimmed",
      (f) => (f.libraryRoot = " /new "),
      { library_root: "/new" },
    ],
    [
      "path template",
      (f) => (f.template = "{name}.{ext}"),
      { path_template: "{name}.{ext}" },
    ],
    [
      "sidecar naming",
      (f) => (f.sidecarNaming = "base_name"),
      { sidecar_naming: "base_name" },
    ],
    [
      "colour labels",
      (f) => (f.pickLabel = null),
      { labels: { pick: null, auto_pick: "yellow" } },
    ],
    [
      "delete after copy",
      (f) => (f.deleteAfterCopy = "never"),
      { delete_after_copy: "never" },
    ],
    [
      "delete after import",
      (f) => (f.deleteAfterImport = "ask"),
      { delete_after_import: "ask" },
    ],
    ["pair view", (f) => (f.pairView = "raw"), { pair_view: "raw" }],
    ["rescan", (f) => (f.rescanMinutes = 0), { import: { rescan_minutes: 0 } }],
    [
      "series, keeping the other series fields",
      (f) => (f.maxGap = 120),
      { series: { ...SAVED.series, group_gap_seconds: 120 } },
    ],
    [
      "way of grouping",
      (f) => (f.grouping = "pause"),
      { series: { ...SAVED.series, grouping: "pause" } },
    ],
    [
      "tightness",
      (f) => (f.tightness = 80),
      { series: { ...SAVED.series, tightness: 80 } },
    ],
    [
      "ranking",
      (f) => (f.weights.noise = 0.2),
      { ranking: { ...SAVED.ranking, noise: 0.2 } },
    ],
    [
      "auto-pick quality as a fraction",
      (f) => (f.autoPickPercent = 70),
      {
        auto_pick: { enabled: true, min_quality: 0.7, suggest_rejects: true },
      },
    ],
    [
      "AI provider",
      (f) => (f.provider = "cpu"),
      { ai: { provider: "cpu", pose: true } },
    ],
    [
      "the wait for an idle computer",
      (f) => {
        f.idle.analysis = true;
        f.idle.minutes = 30;
      },
      { idle: { minutes: 30, critic: true, analysis: true, keep_awake: true } },
    ],
    [
      "taste weight",
      (f) => (f.tastePercent = 80),
      { taste: { personal_weight: 0.8, shared: true } },
    ],
    [
      "critic, trimmed, with an empty rubric as null",
      (f) => {
        f.critic.model = " other ";
        f.critic.scorePercent = 40;
      },
      {
        critic: {
          ...SAVED.critic,
          model: "other",
          score_weight: 0.4,
        },
      },
    ],
    [
      "critique style, with all of them",
      (f) => (f.critic.styles[3]!.run = true),
      {
        critic: {
          ...SAVED.critic,
          styles: SAVED.critic.styles.map((s) =>
            s.style === "backup" ? { ...s, run: true } : s,
          ),
        },
      },
    ],
    [
      "photo rule",
      (f) =>
        (f.critic.styles[0]!.photos = withCondition(
          f.critic.styles[0]!.photos,
          null,
          draftOf({ kind: "camera", name: " iPhone " }),
        )),
      {
        critic: {
          ...SAVED.critic,
          styles: SAVED.critic.styles.map((s) =>
            s.style === "professional"
              ? {
                  ...s,
                  photos: {
                    any: [{ all: [{ kind: "camera", name: "iPhone" }] }],
                  },
                }
              : s,
          ),
        },
      },
    ],
  ])("saves only a changed %s", (_name, edit, expected) => {
    const form = loaded();
    edit(form);
    expect(form.dirty).toBe(true);
    expect(form.update()).toEqual(expected);
  });

  it("is not dirty after an edit is undone", () => {
    const form = loaded();
    form.template = "{name}.{ext}";
    form.template = `${SAVED.path_template} `;
    expect(form.dirty).toBe(false);
  });

  it.each<[string, (f: SettingsForm) => void]>([
    ["taste", (f) => (f.tastePercent = null)],
    ["critique score", (f) => (f.critic.scorePercent = 150)],
    ["RAW potential", (f) => (f.critic.potentialPercent = -1)],
  ])("is not valid with a bad %s percent", (_name, edit) => {
    const form = loaded();
    edit(form);
    expect(form.valid).toBe(false);
  });

  it("does not save an invalid taste weight", () => {
    const form = loaded();
    form.tastePercent = null;
    expect(form.tasteChanged).toBe(false);
    expect(form.update()).toEqual({});
  });

  describe("photo rules", () => {
    const withUnfinished = (enabled: boolean) => {
      const form = loaded();
      form.critic.enabled = enabled;
      const style = form.critic.styles[2]!;
      style.photos = withCondition(style.photos, null, emptyRange("iso"));
      return form;
    };

    it("is not dirty after a rule is back as it was", () => {
      const form = loaded();
      const style = form.critic.styles[1]!;
      const best = draftOf({ kind: "best" });
      style.photos = withCondition(style.photos, null, best);
      expect(form.criticChanged).toBe(true);
      style.photos = withoutCondition(style.photos, best.id);
      expect(form.criticChanged).toBe(false);
      expect(form.dirty).toBe(false);
    });

    it("waits for an unfinished rule, and names its style", () => {
      const form = withUnfinished(true);
      expect(form.unfinishedStyle).toBe("beginner");
      expect(form.dirty).toBe(true);
      expect(form.valid).toBe(false);
      // Loading the settings again drops the edits.
      form.load(SAVED);
      expect(form.unfinishedStyle).toBeNull();
      expect(form.dirty).toBe(false);
    });

    it("keeps the saved rule when critiques are turned off meanwhile", () => {
      const form = withUnfinished(false);
      expect(form.valid).toBe(true);
      expect(form.dirty).toBe(false);
      form.critic.background = true;
      expect(form.update().critic).toEqual({
        ...SAVED.critic,
        background: true,
      });
    });
  });
});

describe("SettingsForm idle minutes", () => {
  it.each<[number | null, boolean]>([
    [15, true],
    [240, true],
    [0, false],
    [241, false],
    [2.5, false],
    [null, false],
  ])("%j can be saved: %j", (minutes, valid) => {
    const f = new SettingsForm();
    f.load(SAVED);
    f.idle.minutes = minutes;
    expect(f.valid).toBe(valid);
    // Nothing waits, so the number does not matter.
    f.idle.critic = false;
    expect(f.valid).toBe(true);
  });
});

it("saves the language of critiques, the app's as none", () => {
  const f = new SettingsForm();
  f.load(SAVED);
  expect(f.critic.language).toBe("");
  f.critic.language = "zh-Hans";
  f.critic.translateExisting = true;
  expect(f.update().critic).toEqual({
    ...SAVED.critic,
    language: "zh-Hans",
    translate_existing: true,
  });
  f.critic.language = "";
  f.critic.translateExisting = false;
  expect(f.dirty).toBe(false);
});
