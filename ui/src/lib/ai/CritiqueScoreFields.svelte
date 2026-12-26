<script lang="ts">
  import { t } from "../i18n";
  import type { CriticPreset } from "../api";
  import { validPercent } from "../settings/percent";
  import { QUALITY_STYLES, styleName, type StyleDraft } from "./styles";

  /** How critiques count in the aesthetic score: which style, how much. */
  interface Props {
    /** The main style. */
    preset: CriticPreset;
    /** What each style is set to do. */
    styles: StyleDraft[];
    background: boolean;
    /** Share of critiques in the aesthetic score, in percent. */
    scorePercent: number | null;
    /** Share of a RAW file's potential in its critique rating, in percent. */
    potentialPercent: number | null;
  }

  let {
    preset = $bindable(),
    styles,
    background,
    scorePercent = $bindable(),
    potentialPercent = $bindable(),
  }: Props = $props();

  const uid = $props.id();
  /** Some style runs, but not the one that counts. */
  const mainWaits = $derived(
    background &&
      styles.some((s) => s.run) &&
      !styles.some((s) => s.run && s.style === preset),
  );
</script>

<div class="score">
  <div
    class="main"
    role="radiogroup"
    aria-labelledby="{uid}-main"
    aria-describedby="{uid}-hint"
  >
    <span id="{uid}-main" class="sub">{t("critic.main")}</span>
    {#each QUALITY_STYLES as style (style)}
      <label class="inline">
        <input
          type="radio"
          name="{uid}-main"
          bind:group={preset}
          value={style}
          data-testid="critic-preset-{style}"
        />
        {styleName(style)}
      </label>
    {/each}
  </div>
  <p class="hint muted" id="{uid}-hint" data-testid="critic-preset-hint">
    {t("critic.mainHint")}
  </p>
  {#if mainWaits}
    <p class="hint warning" role="note" data-testid="critic-main-waits">
      {t("critic.mainNotRun", { style: styleName(preset) })}
    </p>
  {/if}
  <label class="inline">
    {t("background.scoreWeight")}

    <input
      type="number"
      min="0"
      max="100"
      step="5"
      bind:value={scorePercent}
      data-testid="critic-score-weight"
    />
    {t("background.ofAesthetic")}
  </label>
  {#if !validPercent(scorePercent)}
    <p class="hint error-text" data-testid="critic-score-weight-error">
      {t("settings.taste.invalid")}
    </p>
  {/if}
  <p class="hint muted">
    {t("background.scoreHint")}
  </p>
  <label class="inline">
    {t("background.potentialWeight")}

    <input
      type="number"
      min="0"
      max="100"
      step="5"
      bind:value={potentialPercent}
      data-testid="critic-potential-weight"
    />
    {t("background.ofCritique")}
  </label>
  {#if !validPercent(potentialPercent)}
    <p class="hint error-text" data-testid="critic-potential-weight-error">
      {t("settings.taste.invalid")}
    </p>
  {/if}
  <p class="hint muted">
    {t("background.potentialHint")}
  </p>
</div>

<style>
  .score,
  .main {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .main {
    gap: 0.25rem;
  }

  .sub {
    font-size: 0.9rem;
    font-weight: 600;
  }

  .inline {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.9rem;
    flex-wrap: wrap;
  }

  input[type="number"] {
    width: 4.5rem;
  }

  .hint {
    margin: 0;
    font-size: 0.85rem;
  }

  .warning {
    color: var(--warn);
  }
</style>
