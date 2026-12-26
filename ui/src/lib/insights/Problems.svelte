<script lang="ts">
  import { backendText, i18n, T, t } from "../i18n";
  import type { Issue, LibraryInsights } from "../api";
  import {
    byId,
    ISSUES,
    percent,
    type Enlarged,
    type ImageSrc,
  } from "./examples";
  import PhotoRow from "./PhotoRow.svelte";

  /** What goes wrong most: the advice, the recurring problems and the
   * settings they happen at. */
  interface Props {
    insights: LibraryInsights;
    imageSrc: ImageSrc;
    onenlarge: (photo: Enlarged) => void;
  }

  let { insights, imageSrc, onenlarge }: Props = $props();
</script>

{#snippet photos(issue: Issue, ids: number[])}
  {@const name = t(ISSUES[issue])}
  <PhotoRow
    {name}
    alt={t("insights.example", { issue: name })}
    photos={ids.map(byId)}
    {imageSrc}
    {onenlarge}
  />
{/snippet}

{#if insights.advice.length > 0}
  <section data-testid="insights-advice">
    <h3>{t("insights.workOn")}</h3>
    <ul class="advice">
      {#each insights.advice as item (item.issue)}
        <li data-testid={`insights-advice-${item.issue}`}>
          <h4>{backendText(item.title)}</h4>
          <p>{backendText(item.text)}</p>
          <p class="muted note">{backendText(item.evidence)}</p>
          {@render photos(item.issue, item.examples)}
        </li>
      {/each}
    </ul>
  </section>
{/if}

<section>
  <h3>{t("insights.recurring")}</h3>
  <p class="muted note">
    {t("insights.share", {
      critiques: t("count.critiques", { count: insights.with_issues }),
      count: Math.round(insights.half_life_days / 30.4),
    })}
  </p>
  {#if insights.issues.length === 0}
    <p class="muted" data-testid="insights-none">
      {t("insights.none")}
    </p>
  {/if}
  <ul class="issues">
    {#each insights.issues as issue (issue.issue)}
      <li data-testid={`insights-issue-${issue.issue}`}>
        <div class="head">
          <span class="name">{t(ISSUES[issue.issue])}</span>
          <div class="track" aria-hidden="true">
            <span
              class="bar"
              style:width={`${Math.round(issue.weighted_share * 100)}%`}
            ></span>
          </div>
          <span class="value"
            >{percent(issue.weighted_share)}
            <span class="muted"
              >({issue.count.toLocaleString(i18n.language)})</span
            ></span
          >
        </div>
        {@render photos(issue.issue, issue.examples)}
      </li>
    {/each}
  </ul>
</section>

{#if insights.habits.length > 0}
  <section>
    <h3>{t("insights.habits")}</h3>
    <ul class="habits">
      {#each insights.habits as habit (`${habit.issue}-${habit.setting}-${habit.label}`)}
        <li data-testid="insights-habit">
          <T
            key="insights.habit"
            params={{
              issue: t(ISSUES[habit.issue]),
              lift: habit.lift.toFixed(1),
              label: backendText(habit.label),
            }}
          />
          <span class="muted"
            >{t("insights.habitDetail", {
              share: percent(habit.share),
              photos: t("count.photos", { count: habit.critiques }),
              baseline: percent(habit.baseline),
            })}</span
          >
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .advice li {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    padding: 0.8rem 1rem;
    border: 1px solid var(--border);
    border-left: 3px solid var(--accent);
    border-radius: var(--radius);
    background: var(--surface);
  }

  h4 {
    margin: 0;
    font-size: 0.95rem;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .head {
    display: flex;
    align-items: center;
    gap: 0.7rem;
  }

  .name {
    width: 9rem;
    flex: none;
    font-weight: 500;
  }

  .track {
    flex: 1;
    height: 0.6rem;
    min-width: 4rem;
    border-radius: 4px;
    background: var(--surface-2);
    overflow: hidden;
  }

  .bar {
    display: block;
    height: 100%;
    background: var(--accent);
  }

  .value {
    flex: none;
    min-width: 5rem;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .habits {
    gap: 0.5rem;
    font-size: 0.9rem;
  }

  @media (max-width: 40rem) {
    .name {
      width: 6rem;
    }
  }
</style>
