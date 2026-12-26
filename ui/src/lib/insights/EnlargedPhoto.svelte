<script lang="ts">
  import { t } from "../i18n";
  import Icon from "../components/Icon.svelte";
  import { onTop } from "../library/compare-keys";
  import { coverPage } from "../library/cover";
  import type { ExamplePhoto, ImageSrc } from "./examples";

  /** An example photo as large as fits, above the insights. */
  interface Props {
    /** What the row is about. */
    name: string;
    photos: readonly ExamplePhoto[];
    /** The photo it opens with; the others of the row can be gone to. */
    at: number;
    imageSrc: ImageSrc;
    /** Looks up what the critique of a photo says. */
    critique?: (
      photoId: number,
    ) => Promise<{ rating: number; summary: string } | null>;
    onclose: () => void;
    /** Goes to the photo in the library. */
    onlibrary: (photoId: number) => void;
  }

  let { name, photos, at, imageSrc, critique, onclose, onlibrary }: Props =
    $props();

  let index = $derived(at);
  const photo = $derived(photos[index]!);

  /** What was looked up about the photo with this id. */
  let found = $state.raw<ExamplePhoto | null>(null);
  $effect(() => {
    const { id, rating } = photo;
    if (rating !== undefined || !critique) return;
    let latest = true;
    critique(id)
      .then((c) => {
        if (latest && c) found = { id, rating: c.rating, summary: c.summary };
      })
      // The photo is what matters here.
      .catch(() => {});
    return () => (latest = false);
  });
  const said = $derived(found?.id === photo.id ? found : photo);

  /** The photo whose image could not be loaded. */
  let broken = $state<number | null>(null);

  /** The photo `by` further on, around the ends of the row. */
  const beside = (by: number) => (index + by + photos.length) % photos.length;

  // Moving through the row feels instant.
  $effect(() => {
    for (const i of [beside(1), beside(-1)])
      if (i !== index) new Image().src = imageSrc(photos[i]!.id, "preview");
  });

  $effect(coverPage);

  let dialog = $state<HTMLElement>();
  let shown = $state<HTMLButtonElement>();
  $effect(() => shown?.focus({ preventScroll: true }));

  /** Moves the focus among the buttons here, also where the web view's own
   * Tab key leaves buttons out. */
  function tab(back: boolean) {
    const all = [...(dialog?.querySelectorAll("button") ?? [])];
    const from = all.findIndex((b) => b === document.activeElement);
    const to = back ? Math.max(from, 0) - 1 : from + 1;
    all.at(to % all.length)?.focus();
  }

  /** Keys that would scroll the page behind. */
  const SCROLLS = /^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End)$/;

  function onkeydown(e: KeyboardEvent) {
    // Help above has the keys.
    if (!onTop(dialog) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") onclose();
    else if (e.key === "ArrowLeft") index = beside(-1);
    else if (e.key === "ArrowRight") index = beside(1);
    else if (e.key === "Tab") tab(e.shiftKey);
    // Held down, the key that enlarged the photo does not go on to the
    // library.
    else if (!(e.repeat && /^(Enter| )$/.test(e.key)) && !SCROLLS.test(e.key))
      return;
    e.preventDefault();
  }

  function onclick(e: MouseEvent) {
    const on =
      e.target instanceof Element && e.target.closest("button, .about");
    // The second click of a double click on a thumbnail lands here too.
    if (!on && e.detail < 2) onclose();
  }
</script>

<svelte:window {onkeydown} />

<div class="cover" role="presentation" {onclick}>
  <div
    class="dialog"
    role="dialog"
    aria-modal="true"
    aria-label={t("insights.photo.label", { row: name })}
    bind:this={dialog}
    data-testid="insights-photo"
  >
    <div class="stage">
      <button
        class="photo"
        bind:this={shown}
        title={t("insights.photo.library")}
        onclick={() => onlibrary(photo.id)}
        data-photo-id={photo.id}
        data-testid="insights-photo-image"
      >
        {#if broken === photo.id}
          {t("compare.broken")}
        {:else}
          <!-- A new element per photo: a reused <img> keeps showing the
               previous photo until the next one has loaded. -->
          {#key photo.id}
            <img
              src={imageSrc(photo.id, "preview")}
              alt={name}
              draggable="false"
              onerror={() => (broken = photo.id)}
            />
          {/key}
        {/if}
      </button>
    </div>
    <div class="about">
      <div class="said" aria-live="polite">
        {#if said.rating !== undefined}
          <strong data-testid="insights-photo-rating"
            >{t("insights.outOf10", {
              rating: said.rating.toFixed(1),
            })}</strong
          >
        {/if}
        {#if said.summary}
          <span data-testid="insights-photo-summary">{said.summary}</span>
        {/if}
      </div>
      <button
        class="primary"
        onclick={() => onlibrary(photo.id)}
        data-testid="insights-photo-library"
        ><Icon name="photo" /> {t("insights.photo.library")}</button
      >
    </div>
    {#if photos.length > 1}
      <button
        class="dark previous"
        aria-label={t("compare.previous")}
        title={t("compare.previous")}
        onclick={() => (index = beside(-1))}
        data-testid="insights-photo-previous"
        ><Icon name="chevron-left" /></button
      >
      <button
        class="dark next"
        aria-label={t("compare.next")}
        title={t("compare.next")}
        onclick={() => (index = beside(1))}
        data-testid="insights-photo-next"><Icon name="chevron-right" /></button
      >
      <span class="position" data-testid="insights-photo-position"
        >{index + 1} / {photos.length}</span
      >
    {/if}
    <button
      class="dark close"
      aria-label={t("common.close")}
      title={t("common.close")}
      onclick={onclose}
      data-testid="insights-photo-close"><Icon name="x-mark" /></button
    >
  </div>
</div>

<style>
  .cover {
    position: fixed;
    inset: 0;
    z-index: 20;
    background: rgb(13 13 12 / 0.94);
    color: #ececea;
  }

  .dialog {
    height: 100%;
    display: flex;
    flex-direction: column;
  }

  .stage {
    flex: 1;
    min-height: 0;
    display: grid;
    place-items: center;
    padding-top: 1rem;
  }

  /* As large as the image, so that a click beside the photo is one. */
  .photo {
    min-width: 8rem;
    min-height: 8rem;
    padding: 0;
    border: none;
    border-radius: 4px;
    background: none;
    color: #9a9a94;
  }

  .photo img {
    display: block;
    margin: auto;
    max-width: calc(100vw - 9rem);
    max-height: calc(100vh - 8.5rem);
    object-fit: contain;
  }

  .about {
    height: 6.5rem;
    display: flex;
    align-items: center;
    gap: 1.2rem;
    width: min(60rem, calc(100vw - 9rem));
    margin: 0 auto;
  }

  .said {
    flex: 1;
    max-height: 100%;
    overflow-y: auto;
    display: flex;
    align-items: baseline;
    gap: 0.9rem;
    line-height: 1.4;
  }

  strong {
    flex: none;
    font-size: 1.2rem;
  }

  .primary {
    flex: none;
  }

  .dark {
    position: absolute;
    padding: 0.5rem;
    background: #262622;
    border-color: #4a4a45;
    color: #ececea;
    --icon-size: 1.4rem;
  }

  .dark:hover:not(:disabled) {
    background: #3a3a36;
  }

  .previous,
  .next {
    top: 50%;
    transform: translateY(-50%);
  }

  .previous {
    left: 1rem;
  }

  .next {
    right: 1rem;
  }

  .close {
    top: 1rem;
    right: 1rem;
  }

  .position {
    position: absolute;
    top: 1.4rem;
    left: 1rem;
    color: #9a9a94;
    font-size: 0.9rem;
  }
</style>
