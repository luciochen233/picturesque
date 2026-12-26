<script lang="ts">
  import { t } from "../i18n";
  import { ApiError, runNow, type PauseReason, type WaitingWork } from "../api";
  import { canRunNow } from "./pause";

  interface Props {
    work: WaitingWork;
    /** Why the work waits, or `null`. */
    paused: PauseReason | null;
    /** The user asked it not to wait. */
    running?: boolean;
  }

  let { work, paused, running = false }: Props = $props();

  let error = $state<string | null>(null);

  async function set(now: boolean) {
    error = null;
    try {
      await runNow(work, now);
    } catch (e) {
      error = ApiError.from(e).message;
    }
  }
</script>

{#if running}
  <button
    class="small"
    onclick={() => set(false)}
    data-testid="run-later-{work}">{t("run.later")}</button
  >
{:else if canRunNow(paused)}
  <button class="small" onclick={() => set(true)} data-testid="run-now-{work}"
    >{t("run.now")}</button
  >
{/if}
{#if error}
  <span class="error-text" role="alert">{error}</span>
{/if}

<style>
  .small {
    align-self: flex-start;
    padding: 0.2rem 0.6rem;
    font-size: 0.85rem;
  }
</style>
