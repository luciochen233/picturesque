<script lang="ts">
  import { t } from "../i18n";
  import type { ProjectView } from "../api";
  import type { Filters } from "./filters.svelte";
  import { projectTitle } from "./project-title";

  /** The photos of one project, or those in none. */
  interface Props {
    filters: Filters;
    projects: ProjectView[];
  }

  let { filters, projects }: Props = $props();

  const groups = $derived(
    [
      {
        label: t("projects.mine"),
        projects: projects.filter((p) => !p.suggested),
      },
      {
        label: t("projects.suggested"),
        projects: projects.filter((p) => p.suggested),
      },
    ].filter((g) => g.projects.length > 0),
  );
  const chosen = $derived(
    filters.project === null || filters.project === "none"
      ? (filters.project ?? "")
      : String(filters.project.id),
  );

  function choose(value: string) {
    const project = projects.find((p) => String(p.id) === value);
    if (project)
      filters.project = { id: project.id, title: projectTitle(project) };
    else filters.project = value === "none" ? "none" : null;
  }
</script>

<select
  value={chosen}
  onchange={(e) => choose(e.currentTarget.value)}
  aria-label={t("filter.project")}
  data-testid="filter-project"
>
  <option value="">{t("filter.anyProject")}</option>
  <option value="none">{t("filter.noProject")}</option>
  {#each groups as group (group.label)}
    <optgroup label={group.label}>
      {#each group.projects as project (project.id)}
        <option value={String(project.id)}
          >{t("filter.option", {
            value: projectTitle(project),
            count: project.photos,
          })}</option
        >
      {/each}
    </optgroup>
  {/each}
</select>

<style>
  select {
    width: 100%;
  }
</style>
