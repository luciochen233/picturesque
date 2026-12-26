import { t, type MessageKey } from "../i18n";
import type { PhotoSummary } from "../api";
import type { LibraryCursor } from "./library-cursor.svelte";
import type { Regroup } from "./regroup.svelte";
import type { Selection } from "./selection.svelte";
import { isStacked, type StackView } from "./stack";

/** Why a photo's series cannot be split before it, or `null` when it can. */
export function cutProblem(
  photo: PhotoSummary | undefined,
  view: Pick<StackView, "stacked" | "expanded">,
): (MessageKey & `group.cut.${string}`) | null {
  if (!photo) return "group.cut.none";
  if (photo.series_id === null) return "group.cut.alone";
  if (isStacked(photo, view)) return "group.cut.stacked";
  // A series' id is its first photo's: there is nothing before it.
  return photo.id === photo.series_id ? "group.cut.first" : null;
}

/** In the loupe a photo is looked at itself, also one of a stack. */
const APART = { stacked: false, expanded: new Set<number>() };

/**
 * The cut that every Split button and the S key make: right before the
 * current photo, which then starts the new series. J is the way back.
 */
export class SeriesCut {
  /** A Split button is pointed at or has the keyboard focus. */
  aimed = $state(false);

  constructor(
    private readonly list: { readonly photos: PhotoSummary[] },
    private readonly selection: Selection,
    private readonly cursor: LibraryCursor,
    private readonly view: Pick<StackView, "stacked" | "expanded">,
    private readonly regroup: Regroup,
  ) {}

  /** The current photo: the focused one, or the one in the loupe. */
  readonly photo: PhotoSummary | undefined = $derived.by(() => {
    if (this.cursor.loupe !== null) return this.cursor.target()?.photo;
    const { focus } = this.selection;
    return focus === null ? undefined : this.list.photos[focus];
  });

  private readonly problem = $derived.by(() =>
    cutProblem(this.photo, this.cursor.loupe === null ? this.view : APART),
  );

  /** What a Split button says when it cannot be pressed; `null` when it
   * can. The one of a series is only about the photos of that series. */
  blocked(seriesId?: number | null): string | null {
    if (seriesId !== undefined && this.photo?.series_id !== seriesId)
      return t("group.cut.none");
    return this.problem && t(this.problem);
  }

  /** The photo to draw the coming cut in front of. */
  readonly line: number | null = $derived.by(() =>
    this.aimed && this.problem === null ? this.selection.focus : null,
  );

  /** The Split buttons and `s`. */
  async split(): Promise<void> {
    if (this.problem) this.regroup.explain(t(this.problem));
    else if (this.photo) await this.regroup.split(this.photo.id);
  }

  /** `j`: joins the current photo's series to the photo before it. */
  async join(): Promise<void> {
    const { cursor, photo } = this;
    const index = cursor.loupe ?? this.selection.focus;
    if (index === null || !photo) this.regroup.explain(t("group.join.needs"));
    else {
      const stack = cursor.loupe === null && isStacked(photo, this.view);
      await this.regroup.join(photo, index, stack);
    }
  }
}
