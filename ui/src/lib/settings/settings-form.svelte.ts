import type {
  ColorLabel,
  CriticEngine,
  CriticIntensity,
  CriticPreset,
  DeleteAfterCopy,
  DeleteAfterImport,
  PairView,
  ProviderChoice,
  SeriesGrouping,
  Settings,
  SettingsUpdate,
} from "../api";
import { ruleProblem } from "../ai/photo-rule";
import {
  draftedStyles,
  sameStyles,
  styleDrafts,
  type StyleDraft,
} from "../ai/styles";
import { validPercent } from "./percent";

/** The critic's fields as edited; weights in percent. */
export interface CriticForm {
  enabled: boolean;
  backend: CriticEngine;
  server: string;
  model: string;
  /** The main style. */
  preset: CriticPreset;
  rubric: string;
  background: boolean;
  /** Every style, with its photo rule as typed. */
  styles: StyleDraft[];
  /** `""` writes in the language of the app. */
  language: string;
  /** Whether the critiques there are get translated too. */
  translateExisting: boolean;
  intensity: CriticIntensity;
  /** Share of critiques in the aesthetic score, in percent. */
  scorePercent: number | null;
  /** Share of a RAW file's potential in its critique rating, in percent. */
  potentialPercent: number | null;
}

/** The longest wait for an idle computer that can be set. */
export const MAX_IDLE_MINUTES = 240;

const percent = (fraction: number) => Math.round(fraction * 100);

/**
 * The settings form: the saved settings, the values being edited, what
 * changed, and the update that saves the changes. Holds no I/O.
 */
export class SettingsForm {
  saved = $state<Settings | null>(null);
  libraryRoot = $state("");
  template = $state("");
  sidecarNaming = $state<Settings["sidecar_naming"]>("file_extension");
  pickLabel = $state<ColorLabel | null>("green");
  autoLabel = $state<ColorLabel | null>("yellow");
  deleteAfterCopy = $state<DeleteAfterCopy>("verified");
  deleteAfterImport = $state<DeleteAfterImport>("never");
  pairView = $state<PairView>("image");
  grouping = $state<SeriesGrouping>("smart");
  /** How readily smart grouping starts a new series, 0–100. */
  tightness = $state(50);
  maxGap = $state(600);
  maxDistance = $state(16);
  gpsJump = $state(200);
  poseDeg = $state(25);
  viewDeg = $state(30);
  rescanMinutes = $state(5);
  autoPick = $state(true);
  suggestRejects = $state(true);
  /** Minimum quality for auto-pick, in percent. */
  autoPickPercent = $state(50);
  weights = $state({
    sharpness: 0.6,
    exposure: 0.3,
    noise: 0.1,
    aesthetic: 0.4,
  });
  /** Share of the personal taste score in the aesthetic score, in percent. */
  tastePercent = $state<number | null>(50);
  tasteShared = $state(true);
  critic = $state<CriticForm>({
    enabled: false,
    backend: "builtin",
    server: "",
    model: "",
    preset: "professional",
    rubric: "",
    background: false,
    styles: styleDrafts([]),
    language: "",
    translateExisting: false,
    intensity: "gentle",
    scorePercent: 25,
    potentialPercent: 15,
  });
  /** Which background work waits until nobody uses the computer. */
  idle = $state<{
    minutes: number | null;
    critic: boolean;
    analysis: boolean;
    keep_awake: boolean;
  }>({ minutes: 15, critic: true, analysis: false, keep_awake: true });
  provider = $state<ProviderChoice>("auto");
  detectPoses = $state(true);

  readonly scoreValid = $derived(validPercent(this.critic.scorePercent));
  readonly potentialValid = $derived(
    validPercent(this.critic.potentialPercent),
  );
  readonly tasteValid = $derived(validPercent(this.tastePercent));
  /** The first style whose photo rule misses something, or `null`. With
   * critiques off the rules are not on the page, so they block nothing. */
  readonly unfinishedStyle = $derived(
    this.critic.enabled
      ? (this.critic.styles.find((s) => ruleProblem(s.photos))?.style ?? null)
      : null,
  );
  /** The minutes matter only while something waits. */
  readonly idleValid = $derived(
    (!this.idle.critic && !this.idle.analysis) ||
      (Number.isInteger(this.idle.minutes) &&
        this.idle.minutes! >= 1 &&
        this.idle.minutes! <= MAX_IDLE_MINUTES),
  );
  /** Every percent field holds a valid value, and every photo rule is
   * finished. */
  readonly valid = $derived(
    this.scoreValid &&
      this.potentialValid &&
      this.tasteValid &&
      this.idleValid &&
      this.unfinishedStyle === null,
  );

  readonly seriesChanged = $derived.by(() => {
    const s = this.saved?.series;
    return (
      !!s &&
      (this.grouping !== s.grouping ||
        this.tightness !== s.tightness ||
        this.maxGap !== s.group_gap_seconds ||
        this.maxDistance !== s.max_distance ||
        this.gpsJump !== s.gps_jump_m ||
        this.poseDeg !== s.pose_max_deg ||
        this.viewDeg !== s.view_max_yaw_deg)
    );
  });

  readonly rankingChanged = $derived.by(() => {
    const r = this.saved?.ranking;
    return (
      !!r &&
      (this.weights.sharpness !== r.sharpness ||
        this.weights.exposure !== r.exposure ||
        this.weights.noise !== r.noise ||
        this.weights.aesthetic !== r.aesthetic)
    );
  });

  readonly autoPickChanged = $derived.by(() => {
    const a = this.saved?.auto_pick;
    return (
      !!a &&
      (this.autoPick !== a.enabled ||
        this.suggestRejects !== a.suggest_rejects ||
        this.autoPickPercent !== percent(a.min_quality))
    );
  });

  readonly tasteChanged = $derived.by(() => {
    const t = this.saved?.taste;
    return (
      !!t &&
      this.tasteValid &&
      (this.tastePercent !== percent(t.personal_weight) ||
        this.tasteShared !== t.shared)
    );
  });

  readonly criticChanged = $derived.by(() => {
    const s = this.saved?.critic;
    const c = this.critic;
    return (
      !!s &&
      (c.enabled !== s.enabled ||
        c.backend !== s.backend ||
        c.server.trim() !== s.server ||
        c.model.trim() !== s.model ||
        c.preset !== s.preset ||
        c.rubric.trim() !== (s.rubric ?? "") ||
        c.background !== s.background ||
        this.unfinishedStyle !== null ||
        !sameStyles(draftedStyles(c.styles, s.styles), s.styles) ||
        c.intensity !== s.intensity ||
        c.language !== (s.language ?? "") ||
        c.translateExisting !== s.translate_existing ||
        (this.scoreValid && c.scorePercent !== percent(s.score_weight)) ||
        (this.potentialValid &&
          c.potentialPercent !== percent(s.potential_weight)))
    );
  });

  readonly idleChanged = $derived.by(() => {
    const s = this.saved?.idle;
    const i = this.idle;
    return (
      !!s &&
      (i.critic !== s.critic ||
        i.analysis !== s.analysis ||
        i.keep_awake !== s.keep_awake ||
        i.minutes !== s.minutes)
    );
  });

  readonly aiChanged = $derived(
    this.saved !== null &&
      (this.provider !== this.saved.ai.provider ||
        this.detectPoses !== this.saved.ai.pose),
  );

  readonly labelsChanged = $derived(
    this.saved !== null &&
      (this.pickLabel !== this.saved.labels.pick ||
        this.autoLabel !== this.saved.labels.auto_pick),
  );

  /** Something differs from the saved settings. */
  readonly dirty = $derived.by(() => {
    const s = this.saved;
    return (
      !!s &&
      (this.tasteChanged ||
        this.criticChanged ||
        this.idleChanged ||
        this.seriesChanged ||
        this.rankingChanged ||
        this.autoPickChanged ||
        this.aiChanged ||
        this.labelsChanged ||
        this.libraryRoot.trim() !== (s.library_root ?? "") ||
        this.template.trim() !== s.path_template ||
        this.sidecarNaming !== s.sidecar_naming ||
        this.deleteAfterCopy !== s.delete_after_copy ||
        this.deleteAfterImport !== s.delete_after_import ||
        this.pairView !== s.pair_view ||
        this.rescanMinutes !== s.import.rescan_minutes)
    );
  });

  /** Takes the saved settings as the values to edit. */
  load(settings: Settings): void {
    this.saved = settings;
    this.libraryRoot = settings.library_root ?? "";
    this.template = settings.path_template;
    this.sidecarNaming = settings.sidecar_naming;
    this.pickLabel = settings.labels.pick;
    this.autoLabel = settings.labels.auto_pick;
    this.deleteAfterCopy = settings.delete_after_copy;
    this.deleteAfterImport = settings.delete_after_import;
    this.pairView = settings.pair_view;
    this.grouping = settings.series.grouping;
    this.tightness = settings.series.tightness;
    this.maxGap = settings.series.group_gap_seconds;
    this.maxDistance = settings.series.max_distance;
    this.gpsJump = settings.series.gps_jump_m;
    this.poseDeg = settings.series.pose_max_deg;
    this.viewDeg = settings.series.view_max_yaw_deg;
    this.rescanMinutes = settings.import.rescan_minutes;
    this.autoPick = settings.auto_pick.enabled;
    this.suggestRejects = settings.auto_pick.suggest_rejects;
    this.autoPickPercent = percent(settings.auto_pick.min_quality);
    this.weights = { ...settings.ranking };
    this.provider = settings.ai.provider;
    this.detectPoses = settings.ai.pose;
    this.tastePercent = percent(settings.taste.personal_weight);
    this.tasteShared = settings.taste.shared;
    this.idle = { ...settings.idle };
    const c = settings.critic;
    this.critic = {
      enabled: c.enabled,
      backend: c.backend,
      server: c.server,
      model: c.model,
      preset: c.preset,
      rubric: c.rubric ?? "",
      background: c.background,
      styles: styleDrafts(c.styles),
      language: c.language ?? "",
      translateExisting: c.translate_existing,
      intensity: c.intensity,
      scorePercent: percent(c.score_weight),
      potentialPercent: percent(c.potential_weight),
    };
  }

  /** Only what changed, ready for `updateSettings`; empty when nothing did. */
  update(): SettingsUpdate {
    const s = this.saved;
    const update: SettingsUpdate = {};
    if (!s) return update;
    if (this.seriesChanged)
      update.series = {
        ...s.series,
        grouping: this.grouping,
        tightness: this.tightness,
        group_gap_seconds: this.maxGap,
        max_distance: this.maxDistance,
        gps_jump_m: this.gpsJump,
        pose_max_deg: this.poseDeg,
        view_max_yaw_deg: this.viewDeg,
      };
    if (this.rankingChanged) update.ranking = { ...this.weights };
    if (this.aiChanged)
      update.ai = { provider: this.provider, pose: this.detectPoses };
    if (this.tasteChanged)
      update.taste = {
        personal_weight: (this.tastePercent ?? 0) / 100,
        shared: this.tasteShared,
      };
    if (this.criticChanged) {
      const c = this.critic;
      update.critic = {
        enabled: c.enabled,
        backend: c.backend,
        server: c.server.trim(),
        model: c.model.trim(),
        preset: c.preset,
        rubric: c.rubric.trim() || null,
        background: c.background,
        styles: draftedStyles(c.styles, s.critic.styles),
        language: c.language || null,
        translate_existing: c.translateExisting,
        intensity: c.intensity,
        score_weight: (c.scorePercent ?? 0) / 100,
        potential_weight: (c.potentialPercent ?? 0) / 100,
      };
    }
    if (this.idleChanged)
      update.idle = {
        ...this.idle,
        minutes: this.idle.minutes ?? s.idle.minutes,
      };
    if (this.autoPickChanged)
      update.auto_pick = {
        enabled: this.autoPick,
        min_quality: this.autoPickPercent / 100,
        suggest_rejects: this.suggestRejects,
      };
    if (this.rescanMinutes !== s.import.rescan_minutes)
      update.import = { rescan_minutes: this.rescanMinutes };
    if (this.sidecarNaming !== s.sidecar_naming)
      update.sidecar_naming = this.sidecarNaming;
    if (this.labelsChanged)
      update.labels = { pick: this.pickLabel, auto_pick: this.autoLabel };
    if (this.deleteAfterCopy !== s.delete_after_copy)
      update.delete_after_copy = this.deleteAfterCopy;
    if (this.deleteAfterImport !== s.delete_after_import)
      update.delete_after_import = this.deleteAfterImport;
    if (this.pairView !== s.pair_view) update.pair_view = this.pairView;
    if (this.libraryRoot.trim() !== (s.library_root ?? ""))
      update.library_root = this.libraryRoot.trim();
    if (this.template.trim() !== s.path_template)
      update.path_template = this.template.trim();
    return update;
  }
}
