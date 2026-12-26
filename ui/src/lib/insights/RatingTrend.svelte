<script lang="ts">
  import { t } from "../i18n";
  import type { LibraryInsights } from "../api";

  /** The average rating per quarter, and where it is going. */
  interface Props {
    insights: Pick<LibraryInsights, "trend" | "trend_slope">;
  }

  let { insights }: Props = $props();

  const quarterLabel = (q: string) => q.replace("-", " ");

  /** In words, for a slope in rating points per year. */
  function slopeText(slope: number): string {
    const points = Math.abs(slope).toFixed(1);
    if (Math.abs(slope) < 0.1) return t("insights.steady");
    return slope > 0
      ? t("insights.rising", { points })
      : t("insights.falling", { points });
  }
</script>

<section data-testid="insights-trend">
  <h3>{t("insights.trend")}</h3>
  <div class="quarters">
    {#each insights.trend as q (q.quarter)}
      <div
        class="quarter"
        title={t("insights.quarterTitle", {
          critiques: t("count.critiques", { count: q.critiques }),
          rating: q.mean_rating.toFixed(1),
        })}
      >
        <span class="value">{q.mean_rating.toFixed(1)}</span>
        <span class="column" aria-hidden="true">
          <span class="fill" style:height={`${q.mean_rating * 10}%`}></span>
        </span>
        <span class="muted">{quarterLabel(q.quarter)}</span>
      </div>
    {/each}
  </div>
  {#if insights.trend_slope !== null}
    <p class="note" data-testid="insights-slope">
      {slopeText(insights.trend_slope)}
    </p>
  {:else}
    <p class="muted note">
      {t("insights.trendLater")}
    </p>
  {/if}
</section>

<style>
  .quarters {
    display: flex;
    align-items: flex-end;
    gap: 0.6rem;
    overflow-x: auto;
    padding-bottom: 0.3rem;
  }

  .quarter {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.25rem;
    min-width: 3.4rem;
    font-size: 0.8rem;
  }

  .column {
    display: flex;
    align-items: flex-end;
    width: 1.6rem;
    height: 6rem;
    border-radius: 4px;
    background: var(--surface-2);
    overflow: hidden;
  }

  .fill {
    display: block;
    width: 100%;
    background: var(--accent);
  }
</style>
