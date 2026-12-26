<script lang="ts">
  import { t } from "../i18n";
  import type { PhotoFacets, ProjectView } from "../api";
  import FilterChoice from "./FilterChoice.svelte";
  import { SCORE_LABELS } from "./filter-chips";
  import type { Filters, Score } from "./filters.svelte";
  import FlagFilter from "./FlagFilter.svelte";
  import PeopleInView from "./PeopleInView.svelte";
  import ProjectFilter from "./ProjectFilter.svelte";
  import ShootingFilter from "./ShootingFilter.svelte";

  interface Props {
    filters: Filters;
    facets: PhotoFacets;
    /** Every project, to choose one of. */
    projects?: ProjectView[];
    /** Turns every auto-picked photo into a pick. */
    onacceptauto?: () => void;
  }

  let { filters, facets, projects = [], onacceptauto }: Props = $props();

  const series = $derived([
    { value: null, label: t("filter.any") },
    { value: "in_series", label: t("filter.series.inSeries") },
    { value: "single", label: t("filter.series.single") },
    {
      value: "undecided",
      label: t("filter.series.undecided"),
      title: t("filter.series.undecidedTitle"),
    },
    {
      value: "decided",
      label: t("filter.series.decided"),
      title: t("filter.series.decidedTitle"),
    },
  ] as const);

  const people = $derived([
    { value: null, label: t("filter.any") },
    { value: true, label: t("filter.with") },
    { value: false, label: t("filter.without") },
    {
      value: "one",
      label: t("filter.people.one"),
      title: t("filter.chip.onePerson"),
    },
    {
      value: "few",
      label: t("filter.people.few"),
      title: t("filter.chip.fewPeople"),
    },
    {
      value: "many",
      label: t("filter.people.many"),
      title: t("filter.chip.manyPeople"),
    },
  ] as const);

  const SCORES = Object.entries(SCORE_LABELS) as [
    Score,
    (typeof SCORE_LABELS)[Score],
  ][];
  const STEPS = [0, 0.25, 0.5, 0.75];

  /** Photos with at least `stars` stars. */
  const atLeast = (stars: number) =>
    facets.ratings.slice(stars).reduce((a, b) => a + b, 0);

  /** Countries with their total photo counts, most photos first. */
  const countries = $derived.by(() => {
    const byCode: Record<string, { country: string; count: number }> = {};
    for (const p of facets.places) {
      const entry = (byCode[p.value.country_code] ??= {
        country: p.value.country,
        count: 0,
      });
      entry.count += p.count;
    }
    return Object.entries(byCode).sort((a, b) => b[1].count - a[1].count);
  });

  /** Cameras shown before "All N cameras" (the most used first). */
  const CAMERAS_SHOWN = 6;
  let allCameras = $state(false);
  const keyOf = (k: { make: string; model: string }) =>
    `${k.make}\u0000${k.model}`;
  const cameraValue = $derived(filters.camera ? keyOf(filters.camera) : "");
  // The chosen camera stays visible when the list is short.
  const shownCameras = $derived(
    allCameras
      ? facets.cameras
      : facets.cameras.filter(
          (c, i) => i < CAMERAS_SHOWN || keyOf(c.value.key) === cameraValue,
        ),
  );
  const placeValue = $derived(
    filters.place
      ? `${filters.place.country_code}\u0000${filters.place.city ?? ""}`
      : "",
  );

  function setCamera(value: string) {
    const facet = facets.cameras.find((c) => keyOf(c.value.key) === value);
    filters.camera = facet ? { ...facet.value.key } : null;
    filters.cameraLabel = facet?.value.label ?? "";
  }

  function setPlace(value: string) {
    if (!value) {
      filters.place = null;
      return;
    }
    const [code, city] = value.split("\u0000");
    const country = countries.find(([c]) => c === code)?.[1].country ?? code!;
    filters.place = city
      ? { country_code: code!, city, label: `${city}, ${country}` }
      : { country_code: code!, label: country };
  }
</script>

<div class="panel" data-testid="filter-panel">
  <section>
    <h3>{t("filter.flag")}</h3>
    <FlagFilter {filters} {facets} {onacceptauto} />
  </section>

  <section>
    <h3>{t("filter.rating")}</h3>
    <div class="toggles" role="radiogroup" aria-label={t("filter.minRating")}>
      {#each [0, 1, 2, 3, 4, 5] as stars (stars)}
        <button
          role="radio"
          aria-checked={filters.minRating === stars}
          class:on={filters.minRating === stars}
          onclick={() => (filters.minRating = stars)}
          title={stars === 0
            ? t("filter.anyRating")
            : t("filter.ratingTitle", { count: stars, photos: atLeast(stars) })}
        >
          {stars === 0 ? t("filter.any") : t("filter.stars", { count: stars })}
        </button>
      {/each}
    </div>
  </section>

  <section>
    <h3>{t("filter.series")}</h3>
    <FilterChoice
      label={t("filter.series")}
      options={series}
      bind:value={filters.series}
      testid="filter-series"
    />
    <label class="check"
      ><input
        type="checkbox"
        bind:checked={filters.bestOnly}
        data-testid="filter-best-only"
      />
      {t("filter.bestOnly")}</label
    >
  </section>

  {#if projects.length > 0 || filters.project}
    <section>
      <h3>{t("filter.project")}</h3>
      <ProjectFilter {filters} {projects} />
    </section>
  {/if}

  {#if facets.cameras.length > 0}
    <section data-testid="filter-cameras">
      <h3>{t("filter.camera")}</h3>
      <div class="toggles" role="radiogroup" aria-label={t("filter.camera")}>
        <button
          role="radio"
          aria-checked={filters.camera === null}
          class:on={filters.camera === null}
          onclick={() => setCamera("")}>{t("filter.any")}</button
        >
        {#each shownCameras as c (keyOf(c.value.key))}
          {@const on = cameraValue === keyOf(c.value.key)}
          <button
            role="radio"
            aria-checked={on}
            class:on
            onclick={() => setCamera(on ? "" : keyOf(c.value.key))}
            data-testid="filter-camera"
          >
            {c.value.label} <span class="count">{c.count}</span>
          </button>
        {/each}
      </div>
      {#if facets.cameras.length > CAMERAS_SHOWN}
        <button
          class="more"
          onclick={() => (allCameras = !allCameras)}
          aria-expanded={allCameras}
          >{allCameras
            ? t("filter.fewerCameras")
            : t("filter.allCameras", { count: facets.cameras.length })}</button
        >
      {/if}
    </section>
  {/if}

  {#if facets.lenses.length > 0}
    <section>
      <h3>{t("filter.lens")}</h3>
      <select
        value={filters.lens ?? ""}
        onchange={(e) => (filters.lens = e.currentTarget.value || null)}
        aria-label={t("filter.lens")}
        data-testid="filter-lens"
      >
        <option value="">{t("filter.anyLens")}</option>
        {#each facets.lenses as l (l.value)}
          <option value={l.value}
            >{t("filter.option", { value: l.value, count: l.count })}</option
          >
        {/each}
      </select>
    </section>
  {/if}

  <section>
    <h3>{t("filter.shooting")}</h3>
    <ShootingFilter {filters} />
  </section>

  <section data-testid="filter-quality">
    <h3>{t("filter.quality")}</h3>
    {#each SCORES as [score, label] (score)}
      <div class="score">
        <span>{t(label)}</span>
        <div
          class="toggles"
          role="radiogroup"
          aria-label={t("filter.minScore", { score: t(label) })}
        >
          {#each STEPS as min (min)}
            <button
              role="radio"
              aria-checked={filters.minScores[score] === min}
              class:on={filters.minScores[score] === min}
              onclick={() =>
                (filters.minScores = { ...filters.minScores, [score]: min })}
              data-testid={`min-${score}-${min * 100}`}
              >{min === 0
                ? t("filter.any")
                : t("filter.percent", { percent: min * 100 })}</button
            >
          {/each}
        </div>
      </div>
    {/each}
    <label class="check"
      ><input
        type="checkbox"
        bind:checked={filters.hideClosedEyes}
        data-testid="filter-hide-closed-eyes"
      />
      {t("filter.hideEyes")}</label
    >
    <div class="score">
      <span>{t("filter.people")}</span>
      <FilterChoice
        label={t("filter.people")}
        options={people}
        bind:value={filters.people}
        testid="filter-people"
      />
    </div>
    <PeopleInView {filters} />
  </section>

  <section>
    <h3>{t("filter.date")}</h3>
    <label
      >{t("filter.from")}
      <input
        type="date"
        bind:value={filters.from}
        min={facets.first_day}
        max={facets.last_day}
        data-testid="filter-from"
      /></label
    >
    <label
      >{t("filter.to")}
      <input
        type="date"
        bind:value={filters.to}
        min={facets.first_day}
        max={facets.last_day}
        data-testid="filter-to"
      /></label
    >
  </section>

  {#if facets.places.length > 0}
    <section>
      <h3>{t("filter.place")}</h3>
      <select
        value={placeValue}
        onchange={(e) => setPlace(e.currentTarget.value)}
        aria-label={t("filter.place")}
        data-testid="filter-place"
      >
        <option value="">{t("filter.anywhere")}</option>
        {#each countries as [code, { country, count }] (code)}
          <optgroup label={country}>
            <option value={`${code}\u0000`}
              >{t("filter.allOf", { country, count })}</option
            >
            {#each facets.places.filter((p) => p.value.country_code === code) as p (p.value.city)}
              <option value={`${code}\u0000${p.value.city}`}
                >{t("filter.option", {
                  value: p.value.city,
                  count: p.count,
                })}</option
              >
            {/each}
          </optgroup>
        {/each}
      </select>
    </section>
  {/if}
</div>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
    font-size: 0.88rem;
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  h3 {
    font-size: 0.78rem;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }

  .score {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    margin-bottom: 0.4rem;
    font-size: 0.85rem;
  }

  .check {
    display: flex;
    justify-content: flex-start;
    gap: 0.4rem;
    align-items: center;
    font-size: 0.85rem;
  }

  .toggles {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }

  .toggles button {
    padding: 0.2rem 0.55rem;
    font-size: 0.82rem;
    border-radius: 999px;
  }

  .toggles button.on {
    background: var(--fg);
    color: var(--bg);
    border-color: var(--fg);
  }

  .toggles button.on .count {
    opacity: 0.75;
  }

  .count {
    opacity: 0.6;
  }

  .more {
    align-self: flex-start;
    padding: 0;
    border: none;
    background: none;
    font-size: 0.8rem;
    color: var(--muted);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .more:hover {
    background: none;
    color: var(--fg);
  }

  label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  select {
    width: 100%;
  }
</style>
