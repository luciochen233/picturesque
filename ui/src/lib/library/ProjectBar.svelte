<script lang="ts">
  import { t } from "../i18n";
  import type { ProjectView } from "../api";
  import Icon from "../components/Icon.svelte";
  import ProjectName from "./ProjectName.svelte";
  import ProjectNotice from "./ProjectNotice.svelte";
  import { projectSubtitle } from "./project-title";
  import type { Projects } from "./projects.svelte";

  /** Above the photos of an opened project: the way back, its name, and
   * what can be done with it. */
  interface Props {
    projects: Projects;
    project: ProjectView;
    /** The selected photos, to take out of the project. */
    selectedIds: number[];
    /** Takes them out, with the series that stacks stand for; without it,
     * exactly the selected photos. */
    ontakeout?: () => void;
    /** Whether series are shown in sections of their own. */
    sections: boolean;
    onsections: (on: boolean) => void;
    /** Back to all projects; also after the project was deleted. */
    onback: () => void;
  }

  let {
    projects,
    project,
    selectedIds,
    ontakeout = () => void projects.takeOut(now, selectedIds),
    sections,
    onsections,
    onback,
  }: Props = $props();

  /** As the list has it, which every change brings up to date. */
  const listed = $derived(projects.list?.find((p) => p.id === project.id));
  const now = $derived(listed ?? project);
  const about = $derived(
    [projectSubtitle(now), t("count.photos", { count: now.photos })]
      .filter(Boolean)
      .join(" · "),
  );

  // Deleted, here or by undoing how it was made: there is nothing to show.
  let seen: number | null = null;
  $effect(() => {
    if (listed) seen = listed.id;
    else if (projects.list && seen === project.id) {
      seen = null;
      onback();
    }
  });

  async function remove() {
    const followed = seen === project.id;
    if ((await projects.remove(now)) && !followed) onback();
  }

  function back() {
    projects.dismiss();
    onback();
  }
</script>

<div class="bar" data-testid="project-bar">
  <button
    class="small"
    onclick={back}
    title={t("projects.backTitle")}
    data-testid="project-back"
    ><Icon name="folder" /> {t("projects.label")}</button
  >
  <div class="name">
    <ProjectName {projects} project={now}>
      {#snippet children(title)}
        <h2 {title} data-testid="project-title">{title}</h2>
      {/snippet}
    </ProjectName>
  </div>
  <span class="muted" data-testid="project-counts">{about}</span>
  <div class="actions" role="group" aria-label={t("projects.actions")}>
    {#if now.suggested}
      <button
        class="small keep"
        title={t("projects.keepTitle")}
        onclick={() => void projects.keep(now)}
        data-testid="project-keep"
        ><Icon name="bookmark" /> {t("projects.keep")}</button
      >
    {/if}
    <button
      class="small"
      disabled={selectedIds.length === 0}
      title={selectedIds.length === 0
        ? t("projects.takeOutNone")
        : t("projects.takeOutTitle")}
      onclick={() => ontakeout()}
      data-testid="project-take-out">{t("projects.takeOut")}</button
    >
    <button
      class="small"
      title={now.suggested
        ? t("projects.dismissTitle")
        : t("projects.deleteTitle")}
      onclick={() => void remove()}
      data-testid="project-delete"
      ><Icon name={now.suggested ? "x-mark" : "trash"} />
      {now.suggested ? t("projects.dismiss") : t("projects.delete")}</button
    >
    <button
      class="small"
      aria-pressed={sections}
      title={t("calendar.sectionsTitle")}
      onclick={() => onsections(!sections)}
      data-testid="project-sections"
      ><Icon name="queue-list" /> {t("calendar.sections")}</button
    >
  </div>
</div>
<ProjectNotice {projects} />

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
    padding-bottom: 0.6rem;
    font-size: 0.9rem;
  }

  .name {
    display: flex;
    align-items: center;
    gap: 0.2rem;
    min-width: 0;
    max-width: 100%;
  }

  .name:has(:global(input)) {
    width: 20rem;
  }

  h2 {
    min-width: 0;
    overflow: hidden;
    font-size: 1.05rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    margin-left: auto;
  }

  .small {
    height: 2rem;
    padding: 0.2rem 0.7rem;
    font-size: 0.85rem;
    white-space: nowrap;
  }

  .keep {
    border-color: color-mix(in srgb, var(--accent) 60%, var(--border));
  }
</style>
