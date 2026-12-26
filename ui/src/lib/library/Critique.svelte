<script lang="ts">
  import { SvelteMap, SvelteSet } from "svelte/reactivity";
  import { backendText, t } from "../i18n";
  import { styleName, STYLES } from "../ai/styles";
  import CritiqueAdvice from "./CritiqueAdvice.svelte";
  import { critiqueStyle } from "./critique-style.svelte";
  import {
    ApiError,
    type CriticPreset,
    type CriticStatus,
    type CritiqueView,
  } from "../api";

  interface Props {
    photoId: number;
    /** `null` while unknown; nothing is shown while critiques are off. */
    status: CriticStatus | null;
    /** The style asked for when none is chosen and none is stored. */
    main: CriticPreset;
    /** The stored critiques, at most one per style, the main style first. */
    load: (photoId: number) => Promise<CritiqueView[]>;
    /** Asks the model (again, with `refresh`). */
    run: (
      photoId: number,
      style: CriticPreset,
      refresh: boolean,
    ) => Promise<CritiqueView>;
  }

  let { photoId, status, main, load, run }: Props = $props();

  /** The critiques of this photo, by style. */
  const critiques = new SvelteMap<CriticPreset, CritiqueView>();
  /** Why the model gave none, by style. */
  const errors = new SvelteMap<CriticPreset, string>();
  let loadError = $state<string | null>(null);
  /** What the model is asked now (`question`), also for photos left since. */
  const asked = new SvelteSet<string>();
  const question = (id: number, style: CriticPreset) => `${id} ${style}`;

  const style = $derived(
    critiqueStyle.chosen ?? critiques.keys().next().value ?? main,
  );
  const critique = $derived(critiques.get(style));
  const busy = $derived(asked.has(question(photoId, style)));
  const error = $derived(errors.get(style) ?? loadError);
  /** Backup-worthy says whether to keep a photo, not how good it is. */
  const keeps = $derived(style === "backup");

  $effect(() => {
    const id = photoId;
    let latest = true;
    critiques.clear();
    errors.clear();
    loadError = null;
    if (!status?.enabled) return;
    load(id)
      .then((stored) => {
        if (!latest) return;
        // One written since the photo was opened is newer.
        for (const c of stored)
          if (!critiques.has(c.style)) critiques.set(c.style, c);
      })
      .catch((err: unknown) => {
        if (latest)
          loadError = t("critique.loadFailed", {
            error: ApiError.from(err).message,
          });
      });
    return () => (latest = false);
  });

  async function ask(e: Event, refresh: boolean) {
    (e.currentTarget as HTMLElement).blur();
    const id = photoId;
    const wanted = style;
    asked.add(question(id, wanted));
    errors.delete(wanted);
    loadError = null;
    try {
      const c = await run(id, wanted, refresh);
      if (id === photoId) critiques.set(wanted, c);
    } catch (err) {
      if (id === photoId)
        errors.set(wanted, err instanceof ApiError ? err.message : String(err));
    } finally {
      asked.delete(question(id, wanted));
    }
  }

  function choose(e: Event & { currentTarget: HTMLSelectElement }) {
    critiqueStyle.chosen = e.currentTarget.value as CriticPreset;
    // Gives the keyboard back to the shortcuts.
    e.currentTarget.blur();
  }

  function optionText(option: CriticPreset): string {
    const rating = critiques.get(option)?.rating;
    return rating === undefined
      ? styleName(option)
      : t("critique.styleOption", {
          style: styleName(option),
          rating: rating.toFixed(1),
        });
  }
</script>

{#snippet points(list: string[], tone: "good" | "bad", testid: string)}
  <ul class="points {tone}" lang={critique?.language} data-testid={testid}>
    {#each list as point, i (i)}
      <li>{point}</li>
    {/each}
  </ul>
{/snippet}

{#if status?.enabled}
  <section class="critique" data-testid="critique">
    <div class="title">
      <h3 class="why">{t("critique.title")}</h3>
      <select
        value={style}
        onchange={choose}
        aria-label={t("critic.style")}
        data-testid="critique-style"
      >
        {#each STYLES as option (option)}
          <option value={option}>{optionText(option)}</option>
        {/each}
      </select>
    </div>
    {#if critique}
      <p
        class="summary"
        lang={critique.language}
        data-testid="critique-summary"
      >
        <strong
          title={t(keeps ? "critique.keepRatingTitle" : "critique.ratingTitle")}
          >{t(keeps ? "critique.keepRating" : "critique.rating", {
            rating: critique.rating.toFixed(1),
          })}</strong
        >
        {critique.summary}
      </p>
      {#if critique.strengths.length > 0}
        {#if keeps}<h4>{t("critique.keepFor")}</h4>{/if}
        {@render points(critique.strengths, "good", "critique-strengths")}
      {/if}
      {#if critique.weaknesses.length > 0}
        {#if keeps}<h4>{t("critique.keepAgainst")}</h4>{/if}
        {@render points(critique.weaknesses, "bad", "critique-weaknesses")}
      {/if}
      {#if !keeps}<CritiqueAdvice {critique} />{/if}
      <p class="muted by">
        {t("critique.by", { model: backendText(critique.model) })}
        {#if critique.outdated}
          <span data-testid="critique-outdated">{t("critique.outdated")} </span>
        {/if}
        <button
          class="link"
          disabled={busy}
          onclick={(e) => void ask(e, true)}
          data-testid="critique-again"
          >{critique.outdated ? t("critique.again") : t("critique.ask")}</button
        >
      </p>
    {:else}
      <button
        disabled={busy}
        onclick={(e) => void ask(e, false)}
        data-testid="critique-run"
        title={t(keeps ? "critique.keepRunTitle" : "critique.runTitle", {
          model: backendText(status.model),
        })}
        >{busy
          ? t("critique.running")
          : t(keeps ? "critique.keepRun" : "critique.run")}</button
      >
      {#if busy}
        <p class="muted">{t("critique.slow")}</p>
      {:else if status.problem}
        <p class="muted" data-testid="critique-problem">
          {backendText(status.problem)}
        </p>
      {/if}
    {/if}
    {#if error}
      <p class="error-text" data-testid="critique-error">{error}</p>
    {/if}
  </section>
{/if}

<style>
  .title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    margin: 1.2rem 0 0.4rem;
  }

  select {
    padding: 0.15rem 0.35rem;
    background: #262624;
    border-color: #3a3a36;
    color: inherit;
    font-size: 0.8rem;
  }

  h4 {
    margin: 0.5rem 0 0.2rem;
    font-size: 0.8rem;
    color: #9a9a94;
  }

  .why {
    font-size: 0.8rem;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #9a9a94;
  }

  .summary {
    margin: 0 0 0.4rem;
  }

  .points {
    margin: 0 0 0.4rem;
    padding-left: 1.2rem;
  }

  .points.good li::marker {
    content: "+ ";
    color: #3fb36b;
  }

  .points.bad li::marker {
    content: "− ";
    color: #ef6a5b;
  }

  .by {
    font-size: 0.8rem;
  }

  .link {
    border: none;
    background: none;
    padding: 0;
    color: var(--muted);
    font-size: inherit;
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .link:hover {
    background: none;
    color: var(--fg);
  }
</style>
