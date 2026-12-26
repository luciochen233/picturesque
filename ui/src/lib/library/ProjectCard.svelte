<script lang="ts">
  import { t } from "../i18n";
  import { imageUrl, type ProjectView } from "../api";
  import Icon from "../components/Icon.svelte";
  import ProjectName from "./ProjectName.svelte";
  import { projectSubtitle, projectTitle } from "./project-title";
  import type { Projects } from "./projects.svelte";

  /** A project among the others: its best photo, what it is, and what can
   * be done with it. A click anywhere else opens it. */
  interface Props {
    projects: Projects;
    project: ProjectView;
    onopen: () => void;
    onkeep: () => void;
    /** Deletes it, or dismisses a suggested one. */
    onremove: () => void;
  }

  let { projects, project, onopen, onkeep, onremove }: Props = $props();

  /** The cover that could not be shown. */
  let failed = $state<number | null>(null);

  const title = $derived(projectTitle(project));
  const subtitle = $derived(projectSubtitle(project));
</script>

<li class="project" data-project={project.id} data-testid="project-card">
  <div class="cover">
    {#if project.cover_id !== null && failed !== project.cover_id}
      <img
        src={imageUrl(project.cover_id, "grid")}
        alt=""
        loading="lazy"
        decoding="async"
        draggable="false"
        onerror={() => (failed = project.cover_id)}
      />
    {:else}
      <Icon name="photo" />
    {/if}
  </div>
  <div class="title">
    <ProjectName {projects} {project}>
      {#snippet children(text)}
        <h3>
          <button
            class="open"
            title={text}
            onclick={onopen}
            data-testid="project-open">{text}</button
          >
        </h3>
      {/snippet}
    </ProjectName>
    {#if !project.suggested}
      <button
        class="icon-only"
        title={t("projects.deleteTitle")}
        aria-label={t("projects.deleteLabel", { title })}
        onclick={onremove}
        data-testid="project-delete"><Icon name="trash" /></button
      >
    {/if}
  </div>
  <p class="muted">
    {#if subtitle}<span>{subtitle}</span>{/if}
    <span>{t("count.photos", { count: project.photos })}</span>
  </p>
  {#if project.suggested}
    <div class="actions">
      <button
        class="keep"
        title={t("projects.keepTitle")}
        aria-label={t("projects.keepLabel", { title })}
        onclick={onkeep}
        data-testid="project-keep"
        ><Icon name="bookmark" /> {t("projects.keep")}</button
      >
      <button
        title={t("projects.dismissTitle")}
        aria-label={t("projects.dismissLabel", { title })}
        onclick={onremove}
        data-testid="project-dismiss"
        ><Icon name="x-mark" /> {t("projects.dismiss")}</button
      >
    </div>
  {/if}
</li>

<style>
  .project {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
  }

  .project:hover {
    border-color: var(--muted);
  }

  .project:has(.open:focus-visible) {
    outline: 2px solid var(--ring);
    outline-offset: 2px;
  }

  .cover {
    position: relative;
    display: grid;
    place-items: center;
    aspect-ratio: 3 / 2;
    background: var(--surface-2);
    color: var(--muted);
    --icon-size: 1.6rem;
  }

  /* Not part of the size of the card. */
  .cover img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    user-select: none;
  }

  .title {
    display: flex;
    align-items: flex-start;
    gap: 0.1rem;
    padding: 0.5rem 0.4rem 0.15rem 0.75rem;
  }

  h3 {
    flex: 1;
    min-width: 0;
    margin: 0.2rem 0;
    font-size: 0.95rem;
    line-height: 1.35;
  }

  .open {
    /* Two lines at most: the days of a title without a name matter. */
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    width: 100%;
    padding: 0;
    border: none;
    background: none;
    overflow: hidden;
    font-weight: 600;
    text-align: left;
  }

  /* The whole card opens the project; its other buttons are above this. */
  .open::after {
    content: "";
    position: absolute;
    inset: 0;
  }

  .open:focus-visible {
    outline: none;
  }

  p {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0 0.75rem 0.7rem;
    font-size: 0.82rem;
    line-height: 1.45;
  }

  .icon-only {
    position: relative;
    z-index: 1;
    flex: none;
    width: 1.8rem;
    height: 1.8rem;
    padding: 0;
    border-color: transparent;
    background: none;
    color: var(--muted);
    --icon-size: 0.95rem;
  }

  .icon-only:hover {
    background: var(--hover);
    color: var(--danger);
  }

  .actions {
    display: flex;
    gap: 0.4rem;
    margin-top: auto;
    padding: 0 0.75rem 0.75rem;
  }

  .actions button {
    position: relative;
    z-index: 1;
    flex: 1;
    padding: 0.2rem 0.5rem;
    font-size: 0.85rem;
    --icon-size: 0.95rem;
  }

  .keep {
    border-color: color-mix(in srgb, var(--accent) 60%, var(--border));
  }
</style>
