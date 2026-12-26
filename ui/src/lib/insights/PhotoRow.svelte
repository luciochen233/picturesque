<script lang="ts">
  import { t } from "../i18n";
  import type { Enlarged, ExamplePhoto, ImageSrc } from "./examples";

  /** Example photos as thumbnails; a click enlarges one. */
  interface Props {
    /** What the row is about. */
    name: string;
    /** What each photo is called; the row's name when left out. */
    alt?: string;
    photos: readonly ExamplePhoto[];
    imageSrc: ImageSrc;
    onenlarge: (photo: Enlarged) => void;
  }

  let { name, alt = name, photos, imageSrc, onenlarge }: Props = $props();
</script>

<div class="examples">
  {#each photos as photo, at (photo.id)}
    <button
      title={t("insights.photo.enlarge")}
      onclick={(e) => onenlarge({ name, photos, at, from: e.currentTarget })}
      data-photo-id={photo.id}
      data-testid="insights-example"
    >
      <img src={imageSrc(photo.id, "grid")} {alt} loading="lazy" />
      {#if photo.rating !== undefined}
        <span class="rating">{photo.rating.toFixed(1)}</span>
      {/if}
    </button>
  {/each}
</div>

<style>
  .examples {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-top: 0.5rem;
  }

  button {
    position: relative;
    width: 5.5rem;
    height: 5.5rem;
    padding: 0;
    border: none;
    border-radius: 4px;
    background: var(--surface-2);
    overflow: hidden;
    cursor: zoom-in;
  }

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  button:hover img {
    opacity: 0.88;
  }

  .rating {
    position: absolute;
    right: 0.25rem;
    bottom: 0.25rem;
    padding: 0 0.35rem;
    border-radius: 4px;
    background: rgb(13 13 12 / 0.78);
    color: #ececea;
    font-size: 0.8rem;
    font-weight: 600;
  }
</style>
