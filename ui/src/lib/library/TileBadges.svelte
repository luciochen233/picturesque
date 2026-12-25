<script lang="ts">
  import { t, type MessageKey } from "../i18n";
  import Icon from "../components/Icon.svelte";
  import type { PhotoSummary, SuggestedReject } from "../api";
  import { isPair, pairSetting, viewLabel } from "./pair-view.svelte";

  /** The marks at the top left of a tile: decisions, the app's suggestions
   * and what kind of photo it is. */
  interface Props {
    photo: PhotoSummary;
    /** The quality score to show, when sorting by it. */
    quality: string | null;
  }

  let { photo, quality }: Props = $props();

  /** Why the app suggests rejecting a photo, in words. */
  const REJECT_REASONS = {
    blurred: "reject.inText.blurred",
    duplicate: "reject.inText.duplicate",
  } as const satisfies Record<SuggestedReject, MessageKey>;
</script>

<span class="badges">
  {#if photo.flag === "pick"}<span class="badge pick" title={t("tile.pick")}
      ><Icon name="check" /></span
    >{/if}
  {#if photo.keeper && photo.flag === "unflagged"}<span
      class="badge auto"
      title={t("tile.autoTitle")}
      data-testid="tile-auto-picked"
      ><Icon name="check" /> {t("tile.auto")}</span
    >{/if}
  {#if photo.suggested_reject && photo.flag === "unflagged"}<span
      class="badge suggest"
      title={t("tile.suggestTitle", {
        reason: t(REJECT_REASONS[photo.suggested_reject]),
      })}
      data-testid="tile-suggested-reject"
      ><Icon name="x-mark" /> {t("tile.suggest")}</span
    >{/if}
  {#if photo.flag === "reject"}<span
      class="badge reject"
      title={t("tile.rejected")}><Icon name="x-mark" /></span
    >{/if}
  {#if photo.has_raw}<span
      class="badge raw"
      title={isPair(photo)
        ? t("tile.pairTitle", {
            image: viewLabel(photo, "image"),
            shown: viewLabel(photo, pairSetting.view),
          })
        : "RAW"}
      data-testid="tile-raw">RAW</span
    >{/if}
  {#if photo.eyes_closed}<span
      class="badge eyes"
      title={t("tile.eyesTitle")}
      data-testid="tile-eyes-closed">{t("tile.eyes")}</span
    >{/if}
  {#if quality}<span
      class="badge"
      title={t("tile.qualityTitle")}
      data-testid="tile-quality">{quality}</span
    >{/if}
</span>

<style>
  .badges {
    position: absolute;
    top: 6px;
    left: 6px;
    /* Clear of the label of a best photo. */
    max-width: calc(100% - 5rem);
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
  }

  .badge {
    display: inline-flex;
    align-items: center;
    gap: 0.2em;
    --icon-size: 0.85rem;
    font-size: 0.7rem;
    font-weight: 700;
    line-height: 1.35;
    padding: 1px 6px;
    border-radius: 4px;
    background: rgb(0 0 0 / 0.62);
    color: #fff;
  }

  .badge.pick {
    background: var(--accent);
  }

  .badge.auto {
    color: #8ee3ad;
  }

  .badge.reject {
    background: var(--danger);
  }

  /* Like the auto-pick badge: a suggestion, not a decision. */
  .badge.suggest {
    color: #f4a7a7;
  }

  .badge.eyes {
    background: color-mix(in srgb, var(--danger) 80%, black);
  }
</style>
