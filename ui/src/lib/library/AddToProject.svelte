<script lang="ts">
  import { onMount, tick } from "svelte";
  import { t } from "../i18n";
  import type { ProjectView } from "../api";
  import Icon from "../components/Icon.svelte";
  import { projectSubtitle, projectTitle } from "./project-title";
  import ProjectRow from "./ProjectRow.svelte";
  import type { Projects } from "./projects.svelte";

  /** The dialog that puts photos into a project, or into a new one. */
  interface Props {
    projects: Projects;
    /** The photos to add; more than none. */
    photoIds: number[];
    /** Whether their whole series are meant (a series' header, or stacks). */
    wholeSeries?: boolean;
    onclose: () => void;
  }

  let { projects, photoIds, wholeSeries = false, onclose }: Props = $props();

  /** From this many projects on there is a field to find one. */
  const SEARCHED = 8;

  let dialog = $state<HTMLElement>();
  let search = $state("");
  let name = $state("");
  /** How many of the photos each project has; `null` until known. */
  let held = $state.raw<Readonly<Record<number, number>> | null>(null);
  /** The projects being changed. */
  let busy = $state.raw<readonly number[]>([]);
  let creating = $state(false);

  /** The projects in the order they were first shown, new ones on top: a
   * change must not move them from under the pointer. */
  let order: number[] = [];
  const all = $derived.by(() => {
    const now = [...projects.mine, ...projects.suggested];
    const added = now.map((p) => p.id).filter((id) => !order.includes(id));
    order = [...added, ...order];
    return now.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  });
  const searched = $derived(all.length >= SEARCHED);
  const shown = $derived.by(() => {
    const text = searched ? search.trim().toLocaleLowerCase() : "";
    return all.filter((p) =>
      `${projectTitle(p)} ${projectSubtitle(p)}`
        .toLocaleLowerCase()
        .includes(text),
    );
  });

  const has = (project: ProjectView) => held?.[project.id] ?? 0;
  const hasAll = (project: ProjectView) => has(project) >= photoIds.length;

  async function ask() {
    const found = await projects.membership(photoIds);
    // Without an answer a click only adds, which harms nothing.
    if (found) held = found;
    else if (projects.failed) held ??= {};
  }

  async function toggle(project: ProjectView) {
    // Until it is known what the project has, a click could do the opposite
    // of what it is meant to.
    if (held === null || busy.includes(project.id)) return;
    busy = [...busy, project.id];
    await projects.toggle(project, photoIds, hasAll(project), wholeSeries);
    await ask();
    busy = busy.filter((id) => id !== project.id);
  }

  async function create(e: SubmitEvent) {
    e.preventDefault();
    if (creating) return;
    creating = true;
    const made = await projects.create(name, photoIds, wholeSeries);
    if (made) {
      name = "";
      search = "";
      await ask();
      await tick();
      dialog
        ?.querySelector(`[data-project="${made.id}"]`)
        ?.scrollIntoView?.({ block: "nearest" });
      // What is left to do is to close the dialog.
      dialog?.querySelector<HTMLElement>("[data-done]")?.focus();
    }
    creating = false;
  }

  function close() {
    // Said in the dialog already.
    projects.dismiss();
    onclose();
  }

  /** What had the focus before the dialog, which gets it back. */
  const opener = document.activeElement;
  let started = false;

  onMount(() => {
    projects.dismiss();
    dialog?.focus();
    if (projects.list === null) void projects.load();
    void ask();
    return () => {
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  });

  // Once there are projects to choose from, the keys are on the first.
  $effect(() => {
    if (projects.list === null || started) return;
    started = true;
    dialog?.querySelector<HTMLElement>("[data-first], input")?.focus();
  });

  const stops = (selector: string) => [
    ...(dialog?.querySelectorAll<HTMLElement>(selector) ?? []),
  ];

  /** Keeps the Tab key inside the dialog. */
  function wrap(e: KeyboardEvent) {
    const all = stops("button:not(:disabled), input:not(:disabled)");
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = e.shiftKey ? at <= 0 : at === all.length - 1;
    if (!to && at >= 0) return;
    e.preventDefault();
    all.at(e.shiftKey ? -1 : 0)?.focus();
  }

  /** The arrow keys go through the search field and the projects. */
  function move(e: KeyboardEvent, by: number) {
    const all = stops("[data-search], [data-project]");
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    e.preventDefault();
    all[at + by]?.focus();
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") wrap(e);
    else if (e.key === "ArrowDown") move(e, 1);
    else if (e.key === "ArrowUp") move(e, -1);
  }
</script>

<svelte:window {onkeydown} />

<div class="backdrop" role="presentation">
  <div
    class="dialog card"
    role="dialog"
    aria-modal="true"
    aria-labelledby="add-to-project-title"
    aria-describedby="add-to-project-about"
    tabindex="-1"
    bind:this={dialog}
    data-testid="add-to-project"
  >
    <h2 id="add-to-project-title">{t("projects.add.title")}</h2>
    <p class="muted about" id="add-to-project-about">
      {wholeSeries
        ? t("projects.add.wholeSeries")
        : t("projects.add.photos", { count: photoIds.length })}
    </p>
    {#if projects.list === null}
      {#if projects.error}
        <p class="error-text" role="alert">
          {t("projects.loadFailed", { error: projects.error })}
        </p>
      {:else}
        <p class="muted">{t("common.loading")}</p>
      {/if}
    {:else}
      {#if searched}
        <div class="search">
          <Icon name="magnifying-glass" /><input
            type="search"
            bind:value={search}
            placeholder={t("projects.add.search")}
            aria-label={t("projects.add.search")}
            data-first
            data-search
            data-testid="add-to-project-search"
          />
        </div>
      {/if}
      {#if all.length > 0}
        <div class="list" role="group" aria-label={t("projects.add.list")}>
          {#each shown as project, i (project.id)}
            <ProjectRow
              {project}
              held={has(project)}
              count={photoIds.length}
              busy={held === null || busy.includes(project.id)}
              filtered={projects.filtered}
              first={!searched && i === 0}
              onclick={() => void toggle(project)}
            />
          {:else}
            <p class="muted none">{t("projects.add.noMatch")}</p>
          {/each}
        </div>
      {:else}
        <p class="about">{t("projects.add.none")}</p>
      {/if}
      <form onsubmit={create}>
        <label for="add-to-project-name">{t("projects.add.new")}</label>
        <input
          id="add-to-project-name"
          bind:value={name}
          maxlength="100"
          autocomplete="off"
          placeholder={t("projects.add.namePlaceholder")}
          data-testid="add-to-project-name"
        />
        <button
          type="submit"
          class:primary={all.length === 0}
          disabled={creating}
          data-testid="add-to-project-create"
          ><Icon name="plus" /> {t("projects.add.create")}</button
        >
      </form>
    {/if}
    <div class="end">
      <p
        class:error-text={projects.failed}
        role="status"
        data-testid="add-to-project-status"
      >
        {projects.failed ?? projects.notice?.text() ?? ""}
      </p>
      <button
        class:primary={all.length > 0}
        onclick={close}
        data-done
        data-testid="add-to-project-done"
        >{all.length > 0 ? t("common.done") : t("common.cancel")}</button
      >
    </div>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 20;
    display: grid;
    place-items: center;
    background: var(--scrim);
  }

  .dialog {
    width: min(30rem, calc(100vw - 2rem));
    max-height: calc(100vh - 2rem);
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    background: var(--bg);
    outline: none;
  }

  h2 {
    font-size: 1.1rem;
  }

  p {
    margin: 0;
  }

  .about {
    font-size: 0.9rem;
  }

  .search {
    position: relative;
    display: flex;
    align-items: center;
    color: var(--muted);
    --icon-size: 1rem;
  }

  .search :global(.icon) {
    position: absolute;
    left: 0.55rem;
    pointer-events: none;
  }

  .search input {
    width: 100%;
    padding-left: 1.9rem;
  }

  .list {
    flex: 0 1 auto;
    min-height: 3.6rem;
    max-height: 22rem;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 4px;
    overflow-y: auto;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
  }

  .none {
    padding: 0.8rem;
    font-size: 0.9rem;
  }

  form {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  form label {
    font-size: 0.9rem;
    font-weight: 600;
    white-space: nowrap;
  }

  form input {
    flex: 1;
  }

  .end {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.8rem;
    font-size: 0.88rem;
  }

  .end button {
    flex: none;
  }
</style>
