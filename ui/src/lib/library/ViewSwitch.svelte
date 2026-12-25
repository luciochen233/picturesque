<script lang="ts">
  import { t, type MessageKey } from "../i18n";
  import Icon, { type IconName } from "../components/Icon.svelte";
  import type { PhotoView } from "./view-switch";

  /** Changes between the views that cover the timeline; at the same place
   * in each, beside Home. */
  interface Props {
    view: PhotoView;
    /** Whether there is anything to compare the photo with. */
    comparable?: boolean;
    onview: (view: PhotoView) => void;
  }

  let { view, comparable = true, onview }: Props = $props();

  const VIEWS: [
    PhotoView,
    IconName,
    MessageKey & `view.${PhotoView}`,
    MessageKey & `view.${PhotoView}Title`,
  ][] = [
    ["preview", "photo", "view.preview", "view.previewTitle"],
    ["compare", "view-columns", "view.compare", "view.compareTitle"],
    ["classic", "squares-2x2", "view.classic", "view.classicTitle"],
  ];
</script>

<span class="views" role="group" aria-label={t("view.label")}>
  {#each VIEWS as [id, icon, label, title] (id)}
    {@const possible = id === "preview" || comparable}
    <button
      type="button"
      aria-pressed={view === id}
      aria-label={t(label)}
      disabled={!possible}
      title={possible ? t(title) : t("view.needsSeries")}
      onclick={() => view !== id && onview(id)}
      data-testid={`view-${id}`}
      ><Icon name={icon} /> <span class="label">{t(label)}</span></button
    >
  {/each}
</span>

<style>
  .views {
    flex-shrink: 0;
    display: flex;
    height: 2.5rem;
  }

  .views button {
    height: 100%;
    padding: 0 0.75rem;
    background: #262622;
    border-color: #4a4a45;
    border-radius: 0;
    color: #ececea;
    font-size: 0.85rem;
    white-space: nowrap;
  }

  .views button + button {
    border-left: none;
  }

  .views button:first-child {
    border-radius: 6px 0 0 6px;
  }

  .views button:last-child {
    border-radius: 0 6px 6px 0;
  }

  .views button:hover:not(:disabled) {
    background: #3a3a36;
  }

  .views button[aria-pressed="true"] {
    background: #ececea;
    border-color: #ececea;
    color: #141413;
    font-weight: 600;
  }

  /* `views` is the bar the switch is in: only the icons where it is narrow. */
  @container views (max-width: 1090px) {
    .label {
      display: none;
    }

    .views button {
      padding: 0 0.6rem;
      --icon-size: 1.15rem;
    }
  }
</style>
