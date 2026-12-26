<script lang="ts">
  import { tick, type Snippet } from "svelte";
  import { t } from "../i18n";
  import type { ProjectView } from "../api";
  import Icon from "../components/Icon.svelte";
  import PersonNameInput from "./PersonNameInput.svelte";
  import { automaticTitle, projectTitle } from "./project-title";
  import type { Projects } from "./projects.svelte";

  /** What a project is called, and a field to rename it in the same place. */
  interface Props {
    projects: Projects;
    project: ProjectView;
    /** Shows the title while it is not being changed. */
    children: Snippet<[string]>;
  }

  let { projects, project, children }: Props = $props();

  let editing = $state(false);
  let pencil = $state<HTMLButtonElement>();

  const title = $derived(projectTitle(project));

  /** Back to the title; the pencil has the keys again, unless a click gave
   * them to something else. */
  async function end() {
    if (!editing) return;
    editing = false;
    await tick();
    if (document.activeElement === document.body) pencil?.focus();
  }

  function save(name: string) {
    void projects.rename(project, name);
    void end();
  }
</script>

{#if editing}
  <span class="field"
    ><PersonNameInput
      value={project.name}
      label={t("projects.name")}
      placeholder={automaticTitle(project)}
      testid="project-name"
      autofocus
      onsave={save}
      oncancel={() => void end()}
    /></span
  >
{:else}
  {@render children(title)}
  <button
    bind:this={pencil}
    class="pencil"
    title={t("projects.renameTitle")}
    aria-label={t("projects.renameLabel", { title })}
    onclick={() => (editing = true)}
    data-testid="project-rename"><Icon name="pencil" /></button
  >
{/if}

<style>
  .field {
    flex: 1;
    min-width: 0;
  }

  .pencil {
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

  .pencil:hover {
    background: var(--hover);
    color: var(--fg);
  }
</style>
