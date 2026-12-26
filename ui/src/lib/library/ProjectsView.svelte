<script lang="ts">
  import { tick } from "svelte";
  import { T, t } from "../i18n";
  import type { ProjectView } from "../api";
  import Icon from "../components/Icon.svelte";
  import ProjectCard from "./ProjectCard.svelte";
  import ProjectNotice from "./ProjectNotice.svelte";
  import type { Projects } from "./projects.svelte";

  /** All projects: the user's own, and the suggested ones. */
  interface Props {
    projects: Projects;
    onopen: (project: ProjectView) => void;
  }

  let { projects, onopen }: Props = $props();

  let view = $state<HTMLElement>();

  /** Under filters, those with photos that match. */
  const shown = (list: ProjectView[]) =>
    projects.filtered ? list.filter((p) => p.photos > 0) : list;
  const mine = $derived(shown(projects.mine));
  const suggested = $derived(shown(projects.suggested));
  const hidden = $derived(
    (projects.list?.length ?? 0) - mine.length - suggested.length,
  );

  function open(project: ProjectView) {
    projects.dismiss();
    onopen(project);
  }

  /** When the button pressed is gone, its neighbour gets the keys. */
  async function refocus(find: (cards: HTMLElement[]) => HTMLElement | void) {
    await tick();
    if (document.activeElement !== document.body || !view) return;
    const cards = [...view.querySelectorAll<HTMLElement>("[data-project]")];
    find(cards)?.querySelector<HTMLElement>(".open")?.focus();
  }

  async function keep(project: ProjectView) {
    await projects.keep(project);
    await refocus((cards) =>
      cards.find((c) => c.dataset.project === String(project.id)),
    );
  }

  async function remove(project: ProjectView) {
    const at = [...mine, ...suggested].findIndex((p) => p.id === project.id);
    await projects.remove(project);
    await refocus((cards) => cards[Math.min(at, cards.length - 1)]);
  }
</script>

{#snippet cards(list: ProjectView[])}
  <ul class="cards">
    {#each list as project (project.id)}
      <ProjectCard
        {projects}
        {project}
        onopen={() => open(project)}
        onkeep={() => void keep(project)}
        onremove={() => void remove(project)}
      />
    {/each}
  </ul>
{/snippet}

<div
  class="projects"
  role="region"
  aria-label={t("projects.label")}
  data-testid="projects"
  bind:this={view}
>
  {#if projects.error}
    <p class="failed error-text" role="alert" data-testid="projects-error">
      {t("projects.loadFailed", { error: projects.error })}
      <button onclick={() => void projects.load()}>{t("projects.retry")}</button
      >
    </p>
  {/if}
  {#if projects.list === null}
    {#if !projects.error}
      <p class="muted" data-testid="projects-loading">{t("common.loading")}</p>
    {/if}
  {:else if projects.list.length === 0}
    <div class="empty" data-testid="projects-empty">
      <h2>{t("projects.empty")}</h2>
      <p class="muted">{t("projects.emptyIntro")}</p>
      <ul>
        <li>
          <Icon name="folder-plus" /><span><T key="projects.emptyAdd" /></span>
        </li>
        <li>
          <Icon name="sparkles" /><span><T key="projects.emptySuggest" /></span>
        </li>
      </ul>
    </div>
  {:else if mine.length + suggested.length === 0}
    <p class="none muted" data-testid="projects-no-match">
      {t("projects.noMatch")}
    </p>
  {:else}
    {#if mine.length > 0 || !projects.filtered}
      <section data-testid="projects-mine">
        <h2>{t("projects.mine")}</h2>
        {#if mine.length > 0}
          {@render cards(mine)}
        {:else}
          <p class="muted hint">{t("projects.mineEmpty")}</p>
        {/if}
      </section>
    {/if}
    {#if suggested.length > 0}
      <section data-testid="projects-suggested">
        <h2>{t("projects.suggested")}</h2>
        <p class="muted hint">{t("projects.suggestedHint")}</p>
        {@render cards(suggested)}
      </section>
    {/if}
    {#if hidden > 0}
      <p class="muted hint" data-testid="projects-hidden">
        {t("projects.hidden", { count: hidden })}
      </p>
    {/if}
  {/if}
</div>
<ProjectNotice {projects} />

<style>
  .projects {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
    height: 100%;
    min-height: 0;
    overflow-y: auto;
    /* Room for the ring of a focused card, and to scroll the last one out
       from under a notice. */
    padding: 4px 4px 3.5rem;
  }

  section {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  h2 {
    font-size: 1.05rem;
  }

  p {
    margin: 0;
  }

  .hint {
    font-size: 0.88rem;
  }

  .failed {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem 0.6rem;
    font-size: 0.9rem;
  }

  .failed button {
    height: 1.9rem;
    padding: 0.1rem 0.7rem;
    font-size: 0.85rem;
  }

  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(13.5rem, 1fr));
    gap: 0.9rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .none {
    margin-top: 3rem;
    text-align: center;
  }

  .empty {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    max-width: 34rem;
    margin: 3rem auto 0;
  }

  .empty ul {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    margin: 0.4rem 0 0;
    padding: 0;
    list-style: none;
  }

  .empty li {
    display: flex;
    gap: 0.7rem;
    padding: 0.8rem 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    font-size: 0.9rem;
    line-height: 1.45;
    --icon-size: 1.2rem;
  }

  .empty li :global(.icon) {
    flex: none;
    margin-top: 0.1rem;
    color: var(--accent);
  }
</style>
