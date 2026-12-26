<script lang="ts">
  import { t } from "../i18n";
  import { MAX_IDLE_MINUTES } from "./settings-form.svelte";

  interface Props {
    /** Minutes without use; `null` while the field is empty. */
    minutes: number | null;
    /** The background critic waits. */
    critic: boolean;
    /** The analysis of new photos waits. */
    analysis: boolean;
    /** Keep the computer from sleeping until that work is done. */
    keepAwake: boolean;
    /** Whether `minutes` can be saved. */
    valid: boolean;
  }

  let {
    minutes = $bindable(),
    critic = $bindable(),
    analysis = $bindable(),
    keepAwake = $bindable(),
    valid,
  }: Props = $props();
</script>

<div class="field">
  <span class="label">{t("settings.idle")}</span>
  <label class="inline">
    <input type="checkbox" bind:checked={critic} data-testid="idle-critic" />
    {t("settings.idle.critic")}
  </label>
  <label class="inline">
    <input
      type="checkbox"
      bind:checked={analysis}
      data-testid="idle-analysis"
    />
    {t("settings.idle.analysis")}
  </label>
  {#if critic || analysis}
    <label class="inline">
      {t("settings.idle.after")}
      <input
        type="number"
        min="1"
        max={MAX_IDLE_MINUTES}
        step="1"
        bind:value={minutes}
        aria-invalid={!valid}
        data-testid="idle-minutes"
      />
      {t("settings.idle.minutes")}
    </label>
    {#if !valid}
      <p class="hint error-text" role="alert" data-testid="idle-minutes-error">
        {t("settings.idle.invalid", { max: MAX_IDLE_MINUTES })}
      </p>
    {/if}
    <p class="hint muted">{t("settings.idle.hint")}</p>
    <label class="inline">
      <input
        type="checkbox"
        bind:checked={keepAwake}
        data-testid="idle-awake"
      />
      {t("settings.idle.awake")}
    </label>
    <p class="hint muted">{t("settings.idle.awakeHint")}</p>
  {/if}
</div>

<style>
  .field {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .label {
    font-weight: 600;
    font-size: 0.9rem;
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
</style>
