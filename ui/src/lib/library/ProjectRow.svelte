<script lang="ts">
  import { t } from "../i18n";
  import { imageUrl, type ProjectView } from "../api";
  import Icon from "../components/Icon.svelte";
  import { projectSubtitle, projectTitle } from "./project-title";

  /** A project to put photos into or take them out of, with a check for
   * those that have the photos. */
  interface Props {
    project: ProjectView;
    /** How many of the photos it has, and how many photos there are. */
    held: number;
    count: number;
    /** Being changed, or not known yet. */
    busy: boolean;
    /** Whether filters leave photos out of its count. */
    filtered: boolean;
    /** Whether it gets the keys when the dialog opens. */
    first: boolean;
    onclick: () => void;
  }

  let { project, held, count, busy, filtered, first, onclick }: Props =
    $props();

  const all = $derived(held >= count);
  const some = $derived(held > 0 && !all);
  const about = $derived(
    [
      some && t("projects.add.hasSome", { held, count }),
      project.suggested && t("projects.suggested"),
      projectSubtitle(project),
      !filtered && t("count.photos", { count: project.photos }),
    ]
      .filter(Boolean)
      .join(" · "),
  );
</script>

<button
  class="row"
  role="checkbox"
  aria-checked={all ? "true" : some ? "mixed" : "false"}
  aria-busy={busy}
  {onclick}
  data-first={first || undefined}
  data-project={project.id}
  data-testid="add-to-project-row"
>
  <span class="box" aria-hidden="true"
    >{#if all}<Icon name="check" />{:else if some}<span class="dash"
      ></span>{/if}</span
  >
  <span class="cover">
    {#if project.cover_id !== null}
      <img
        src={imageUrl(project.cover_id, "grid")}
        alt=""
        loading="lazy"
        draggable="false"
      />
    {/if}
  </span>
  <span class="text">
    <span class="title">{projectTitle(project)}</span>
    <span class="muted">{about}</span>
  </span>
</button>

<style>
  .row {
    flex: none;
    display: flex;
    align-items: center;
    gap: 0.7rem;
    padding: 0.35rem 0.6rem;
    border: none;
    border-radius: var(--radius-sm);
    background: none;
    text-align: left;
  }

  .row:hover {
    background: var(--hover);
  }

  .box {
    flex: none;
    display: grid;
    place-items: center;
    width: 1.15rem;
    height: 1.15rem;
    border: 1.5px solid var(--muted);
    border-radius: 5px;
    --icon-size: 0.9rem;
  }

  .row:is([aria-checked="true"], [aria-checked="mixed"]) .box {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--accent-fg);
  }

  .dash {
    width: 0.6rem;
    height: 2px;
    border-radius: 1px;
    background: currentColor;
  }

  .cover {
    flex: none;
    width: 3rem;
    height: 2.25rem;
    overflow: hidden;
    border-radius: 4px;
    background: var(--surface-2);
  }

  .cover img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .text {
    min-width: 0;
    display: flex;
    flex-direction: column;
    line-height: 1.35;
  }

  .text > * {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .title {
    font-size: 0.92rem;
    font-weight: 600;
  }

  .text .muted {
    font-size: 0.8rem;
  }
</style>
