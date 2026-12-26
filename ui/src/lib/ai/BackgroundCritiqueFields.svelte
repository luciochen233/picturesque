<script lang="ts">
  import { t } from "../i18n";
  import type { BackgroundCritiqueStatus, CriticIntensity } from "../api";
  import { pauseText } from "../activity/pause";
  import RunNow from "../activity/RunNow.svelte";
  import { formatTimeLeft } from "./duration";
  import { styleName, type StyleDraft } from "./styles";

  interface Props {
    background: boolean;
    intensity: CriticIntensity;
    /** What each style is set to do. */
    styles: StyleDraft[];
    /** `null` while unknown. */
    progress: BackgroundCritiqueStatus | null;
    /** Whether the critic fields differ from the saved settings. */
    unsaved: boolean;
  }

  let {
    background = $bindable(),
    intensity = $bindable(),
    styles,
    progress,
    unsaved,
  }: Props = $props();

  const INTENSITIES: {
    id: CriticIntensity;
    label: "background.gentle" | "background.full";
  }[] = [
    {
      id: "gentle",
      label: "background.gentle",
    },
    { id: "full", label: "background.full" },
  ];

  const toRun = $derived(styles.filter((s) => s.run).length);
  const done = $derived(
    progress !== null && progress.missing === 0 && progress.stale === 0,
  );
</script>

<div class="background">
  <label class="inline">
    <input
      type="checkbox"
      bind:checked={background}
      data-testid="critic-background"
    />
    {t("background.enable")}
  </label>
  <p class="hint muted">
    {t("background.hint")}
  </p>
  {#if background && toRun === 0}
    <p class="hint warning" role="note" data-testid="critic-no-style">
      {t("background.noStyle")}
    </p>
  {:else if !background && toRun > 0}
    <p class="hint muted" role="note" data-testid="critic-styles-wait">
      {t("background.off", { count: toRun })}
    </p>
  {/if}
  {#if background}
    <label class="inline">
      {t("background.intensity")}

      <select bind:value={intensity} data-testid="critic-intensity">
        {#each INTENSITIES as option (option.id)}
          <option value={option.id}>{t(option.label)}</option>
        {/each}
      </select>
    </label>
  {/if}
  {#if background}
    <p class="hint muted" data-testid="critic-progress">
      {#if unsaved}
        {t("critic.saveFirst")}
      {:else if progress && progress.enabled}
        {t("background.progress", {
          done: progress.critiqued,
          total: progress.total,
        })}
        {#if progress.stale > 0}
          {t("background.stale", { count: progress.stale })}
        {/if}
        {#if progress.seconds_left !== null && !done}
          {t("background.left", {
            time: formatTimeLeft(progress.seconds_left),
          })}
        {/if}
        {#if done}
          {t("background.done")}
        {:else if progress.paused}
          {t("background.paused", { reason: pauseText(progress.paused) })}
        {:else if progress.running}
          {t("background.running")}
        {/if}
      {/if}
    </p>
    {#if !unsaved && progress?.enabled && !done}
      <RunNow
        work="critic"
        paused={progress.paused}
        running={progress.run_now}
      />
    {/if}
    {#if !unsaved && progress?.enabled && progress.styles.length > 1}
      <ul class="hint muted" data-testid="critic-style-progress">
        {#each progress.styles as s (s.style)}
          <li>
            {t("background.styleProgress", {
              style: styleName(s.style),
              done: s.critiqued,
              total: s.total,
            })}
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</div>

<style>
  .background {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .inline {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.9rem;
    flex-wrap: wrap;
  }

  .hint {
    margin: 0;
    font-size: 0.85rem;
  }

  ul.hint {
    padding-left: 1.2rem;
  }

  .warning {
    color: var(--warn);
  }
</style>
