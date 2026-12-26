<script lang="ts">
  import { t } from "../i18n";
  import type { BackgroundCritiqueStatus } from "../api";
  import { styleName } from "../ai/styles";
  import RunNow from "./RunNow.svelte";
  import {
    critiqueExtraLines,
    critiqueFailedLine,
    critiqueHeadline,
    critiqueLeft,
  } from "./critique-ring";

  interface Props {
    status: BackgroundCritiqueStatus | null;
    onsettings?: () => void;
  }

  let { status, onsettings }: Props = $props();

  const extra = $derived(status ? critiqueExtraLines(status) : []);
  const failed = $derived(status ? critiqueFailedLine(status) : null);
  const percent = $derived(
    status && status.total > 0
      ? Math.round((status.critiqued / status.total) * 100)
      : 0,
  );
  const phase = $derived(
    !status || (status.paused && !status.running)
      ? "paused"
      : status.running
        ? "running"
        : critiqueLeft(status) > 0
          ? "waiting"
          : "done",
  );
</script>

<section class="card critique" aria-labelledby="critique-title">
  <div class="heading">
    <h2 id="critique-title">{t("critique.title")}</h2>
    {#if status?.enabled}
      <span class="muted" data-testid="activity-critique-state"
        >{t(`critique.phase.${phase}`)}</span
      >
    {/if}
  </div>
  {#if !status?.enabled}
    <p class="muted" data-testid="activity-critique-off">
      {t("critique.off")}
      {#if onsettings}
        <button class="link" onclick={onsettings}
          >{t("common.openSettings")}</button
        >
      {/if}
    </p>
  {:else if status.styles.length === 0}
    <p class="muted" data-testid="activity-critique-no-style">
      {t("critique.noStyle")}
      {#if onsettings}
        <button class="link" onclick={onsettings}
          >{t("common.openSettings")}</button
        >
      {/if}
    </p>
  {:else}
    <p data-testid="activity-critique-count">
      {t("critique.count", { done: status.critiqued, total: status.total })}
    </p>
    <progress max="100" value={percent} aria-label={t("critique.progress")}
    ></progress>
    {#if status.styles.length > 1}
      <ul class="styles" data-testid="activity-critique-styles">
        {#each status.styles as s (s.style)}
          {@const style = styleName(s.style)}
          <li>
            <span
              >{t("critique.styleLine", {
                style,
                done: s.critiqued,
                total: s.total,
              })}</span
            >
            <progress
              max={Math.max(1, s.total)}
              value={s.critiqued}
              aria-label={t("critique.styleProgress", { style })}
            ></progress>
          </li>
        {/each}
      </ul>
    {/if}
    <ul data-testid="activity-critique-details">
      {#if status.paused && !status.running}
        <li>{critiqueHeadline(status)}</li>
      {/if}
      {#each extra as line (line)}
        <li>{line}</li>
      {/each}
      {#if failed}
        <li class="error-text">{failed}</li>
      {/if}
    </ul>
    {#if critiqueLeft(status) > 0}
      <RunNow work="critic" paused={status.paused} running={status.run_now} />
    {/if}
  {/if}
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  ul {
    margin: 0;
    padding-left: 1rem;
    font-size: 0.85rem;
  }

  progress {
    width: 100%;
  }

  .styles {
    list-style: none;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .link {
    border: none;
    background: none;
    padding: 0;
    color: var(--muted);
    text-decoration: underline;
  }
</style>
