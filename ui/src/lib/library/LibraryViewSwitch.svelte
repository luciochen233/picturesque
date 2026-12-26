<script lang="ts">
  import { t, type MessageKey } from "../i18n";
  import Icon, { type IconName } from "../components/Icon.svelte";
  import { LIBRARY_VIEWS, type LibraryViewName } from "./library-views.svelte";

  /** The four ways to browse the library, first in its bar. */
  interface Props {
    current: LibraryViewName;
    /** Also for the current view: that leaves an opened day or project. */
    onshow: (view: LibraryViewName) => void;
  }

  let { current, onshow }: Props = $props();

  const ICONS: Record<LibraryViewName, IconName> = {
    photos: "photo",
    series: "queue-list",
    calendar: "calendar-days",
    projects: "folder",
  };
  const label = (view: LibraryViewName) =>
    t(`views.${view}` satisfies MessageKey);
  const title = (view: LibraryViewName) =>
    t(`views.${view}Title` satisfies MessageKey);
</script>

<!-- Pressed buttons, not radio buttons: the arrow keys stay with the photos,
     also right after a click here. -->
<div
  class="views"
  role="group"
  aria-label={t("views.label")}
  data-testid="library-views"
>
  {#each LIBRARY_VIEWS as view (view)}
    <button
      type="button"
      aria-pressed={current === view}
      title={title(view)}
      onclick={() => onshow(view)}
      data-testid={`view-${view}`}
      ><Icon name={ICONS[view]} /> {label(view)}</button
    >
  {/each}
</div>

<style>
  .views {
    flex-shrink: 0;
    display: flex;
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 9px;
    background: var(--surface-2);
  }

  button {
    height: 1.75rem;
    padding: 0 0.7rem;
    border-color: transparent;
    border-radius: 7px;
    background: none;
    color: var(--muted);
    font-size: 0.88rem;
    font-weight: 600;
    white-space: nowrap;
  }

  button:hover:not(:disabled) {
    border-color: transparent;
    background: var(--hover);
    color: var(--fg);
  }

  /* Raised like a key, and not told by color alone. */
  button[aria-pressed="true"],
  button[aria-pressed="true"]:hover {
    border-color: var(--border);
    background: var(--surface);
    color: var(--fg);
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.12);
  }

  button[aria-pressed="true"] :global(.icon) {
    color: var(--accent);
  }
</style>
