<script lang="ts">
  import { i18n, t } from "../i18n";
  import {
    ApiError,
    imageUrl,
    type CriticPreset,
    type CritiqueView,
    type LibraryInsights,
    type RatedPhoto,
  } from "../api";
  import FilterChoice from "../library/FilterChoice.svelte";
  import EnlargedPhoto from "./EnlargedPhoto.svelte";
  import type { Enlarged, ExamplePhoto, ImageSrc } from "./examples";
  import PhotoRow from "./PhotoRow.svelte";
  import Problems from "./Problems.svelte";
  import RatingTrend from "./RatingTrend.svelte";

  interface Props {
    /** Loads the insights in a style, or in the main one (injectable for
     * tests). */
    load: (style?: CriticPreset) => Promise<LibraryInsights>;
    /** The stored critiques of a photo, to say what they say about an
     * enlarged one. */
    critiques?: (photoId: number) => Promise<CritiqueView[]>;
    /** Whether the view is on screen; it reloads each time it is shown. */
    visible: boolean;
    /** Goes to the settings, where critiques are switched on. */
    onsettings?: () => void;
    /** Goes to a photo in the library. */
    onphoto?: (photoId: number) => void;
    imageSrc?: ImageSrc;
  }

  let {
    load,
    critiques,
    visible,
    onsettings,
    onphoto,
    imageSrc = (id, size) => imageUrl(id, size),
  }: Props = $props();
  let insights = $state.raw<LibraryInsights | null>(null);
  let error = $state<string | null>(null);
  /** The style chosen here; until then, the main one. */
  let chosen = $state<CriticPreset | undefined>();
  let enlarged = $state.raw<Enlarged | null>(null);

  /** Counts loads, so a slow older one cannot overwrite a newer one. */
  let latest = 0;

  $effect(() => {
    if (!visible) return;
    const mine = ++latest;
    load(chosen)
      .then((i) => {
        if (mine !== latest) return;
        insights = i;
        error = null;
      })
      .catch((e: unknown) => {
        if (mine === latest) error = ApiError.from(e).message;
      });
  });

  const STYLES: readonly CriticPreset[] = [
    "professional",
    "amateur",
    "beginner",
    "backup",
  ];

  /** The styles to choose from: those with critiques, and the one shown. */
  const styles = $derived.by(() => {
    if (!insights) return [];
    const { style: shown, styles: found } = insights;
    return STYLES.flatMap((value) => {
      const count = found.find((s) => s.style === value)?.critiques ?? 0;
      if (count === 0 && value !== shown) return [];
      return {
        value,
        label: t(`critic.preset.${value}`),
        title: t("count.critiques", { count }),
      };
    });
  });

  /** The highest and the lowest rated photos, under names that fit. */
  const rows = $derived.by(() => {
    if (!insights) return [];
    const { style, highest, lowest } = insights;
    const backup = style === "backup";
    const row = (id: string, name: string, photos: RatedPhoto[]) => ({
      id,
      name,
      photos: photos.map(({ photo_id: id, rating, summary }): ExamplePhoto => ({
        id,
        rating,
        summary,
      })),
    });
    return [
      row("highest", t(backup ? "insights.keep" : "insights.highest"), highest),
      row("lowest", t(backup ? "insights.couldGo" : "insights.lowest"), lowest),
    ].filter((r) => r.photos.length > 0);
  });

  /** What the critique in the style shown says about a photo. */
  async function critique(photoId: number) {
    const all = (await critiques?.(photoId)) ?? [];
    return all.find((c) => c.style === insights?.style) ?? null;
  }

  function shrink() {
    enlarged?.from.focus({ preventScroll: true });
    enlarged = null;
  }

  function toLibrary(photoId: number) {
    enlarged = null;
    onphoto?.(photoId);
  }
</script>

<div class="insights" data-testid="insights">
  <div class="top">
    <h2>{t("insights.title")}</h2>
    {#if styles.length > 1}
      <FilterChoice
        label={t("insights.style")}
        options={styles}
        bind:value={
          () => chosen ?? insights!.style, (style) => (chosen = style)
        }
        testid="insights-style"
      />
    {/if}
  </div>
  <!-- A failure while drawing shows instead of a page stuck loading. -->
  <svelte:boundary>
    {#if error}
      <p class="error-text" role="alert">{error}</p>
    {:else if !insights}
      <p class="muted">{t("common.loading")}</p>
    {:else if insights.critiques === 0}
      <div class="empty" data-testid="insights-empty">
        <p class="muted">
          {insights.styles.length > 0
            ? t("insights.emptyStyle", {
                style: t(`critic.preset.${insights.style}`),
              })
            : t("insights.empty")}
        </p>
        {#if onsettings}
          <button class="primary" onclick={onsettings}
            >{t("insights.openSettings")}</button
          >
        {/if}
      </div>
    {:else}
      <div class="tiles">
        <div class="tile">
          <span class="label">{t("insights.critiques")}</span>
          <span class="big"
            >{insights.critiques.toLocaleString(i18n.language)}</span
          >
          {#if insights.as_of}
            <span class="muted"
              >{t("insights.upTo", { date: insights.as_of })}</span
            >
          {/if}
        </div>
        <div class="tile">
          <span class="label">{t("insights.average")}</span>
          <span class="big" data-testid="insights-rating">
            {t("insights.outOf10", {
              rating: insights.weighted_rating?.toFixed(1) ?? "–",
            })}
          </span>
          {#if insights.style === "backup"}
            <span class="muted">{t("insights.backupScale")}</span>
          {/if}
          <span class="muted"
            >{t("insights.recent", {
              mean: insights.mean_rating?.toFixed(1) ?? "–",
            })}</span
          >
        </div>
      </div>

      {#if insights.critiques < insights.min_critiques}
        <p class="muted note" data-testid="insights-few">
          {t("insights.few", {
            critiques: t("count.critiques", { count: insights.critiques }),
            min: insights.min_critiques,
          })}
        </p>
      {/if}

      <!-- How much a photo is worth keeping names no problems. -->
      {#if insights.style !== "backup"}
        {#if insights.with_issues === 0}
          <p class="muted note" data-testid="insights-no-issues">
            {t("insights.noIssues")}
          </p>
        {:else}
          <Problems
            {insights}
            {imageSrc}
            onenlarge={(photo) => (enlarged = photo)}
          />
        {/if}
      {/if}

      {#each rows as row (row.id)}
        <section data-testid={`insights-${row.id}`}>
          <h3>{row.name}</h3>
          <PhotoRow
            name={row.name}
            photos={row.photos}
            {imageSrc}
            onenlarge={(photo) => (enlarged = photo)}
          />
        </section>
      {/each}

      {#if insights.trend.length > 0}
        <RatingTrend {insights} />
      {/if}
    {/if}
    {#snippet failed(e)}
      <p class="error-text" role="alert">
        {t("insights.failed", { error: ApiError.from(e).message })}
      </p>
    {/snippet}
  </svelte:boundary>
</div>
{#if enlarged && visible}
  <EnlargedPhoto
    name={enlarged.name}
    photos={enlarged.photos}
    at={enlarged.at}
    {imageSrc}
    {critique}
    onclose={shrink}
    onlibrary={toLibrary}
  />
{/if}

<style>
  .insights {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    max-width: 72rem;
  }

  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem 1.2rem;
  }

  .empty {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.6rem;
  }

  h2 {
    font-size: 1.05rem;
  }

  /* Also of the sections in components of their own. */
  .insights :global(h3) {
    font-size: 0.95rem;
    margin-bottom: 0.4rem;
  }

  .insights :global(p) {
    margin: 0;
  }

  .insights :global(.note) {
    font-size: 0.85rem;
  }

  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
    gap: 0.8rem;
  }

  .tile {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    padding: 0.8rem 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    min-width: 0;
  }

  .label {
    font-size: 0.8rem;
    color: var(--muted);
  }

  .big {
    font-size: 1.5rem;
    font-weight: 600;
  }

  .tile .muted {
    font-size: 0.85rem;
  }
</style>
