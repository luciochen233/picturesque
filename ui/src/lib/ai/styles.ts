import type { CriticPreset, CriticStyle, PhotoRule } from "../api";
import { t, type MessageKey } from "../i18n";
import { sameRule, toDraft, toRule, type DraftRule } from "./photo-rule";

/** Every style of critique, in the order of `CriticPreset::ALL`. */
export const STYLES = [
  "professional",
  "amateur",
  "beginner",
  "backup",
] as const satisfies readonly CriticPreset[];

/** The styles that judge how good a photo is: one of them counts in the
 * aesthetic score, and the custom rubric is for them. */
export const QUALITY_STYLES = STYLES.filter((s) => s !== "backup");

const NOTES = {
  professional: "critic.preset.professionalNote",
  amateur: "critic.preset.amateurNote",
  beginner: "critic.preset.beginnerNote",
  backup: "critic.preset.backupNote",
} as const satisfies Record<CriticPreset, MessageKey>;

export const styleName = (style: CriticPreset): string =>
  t(`critic.preset.${style}`);

export const styleNote = (style: CriticPreset): string => t(NOTES[style]);

/** What the background critic does with one style, as edited. */
export interface StyleDraft {
  style: CriticPreset;
  run: boolean;
  photos: DraftRule;
}

/** The saved styles as values to edit: every style once. */
export function styleDrafts(saved: readonly CriticStyle[]): StyleDraft[] {
  return STYLES.map((style) => {
    const known = saved.find((s) => s.style === style);
    return {
      style,
      run: known?.run ?? false,
      photos: toDraft(known?.photos ?? { any: [] }),
    };
  });
}

/** The styles to save. A rule that is not finished stays as it was saved:
 * half of a rule would run for the wrong photos. */
export function draftedStyles(
  drafts: readonly StyleDraft[],
  saved: readonly CriticStyle[],
): CriticStyle[] {
  const before = (style: CriticPreset): PhotoRule =>
    saved.find((s) => s.style === style)?.photos ?? { any: [] };
  return drafts.map(({ style, run, photos }) => ({
    style,
    run,
    photos: toRule(photos) ?? before(style),
  }));
}

/** Whether two lists do the same with every style. */
export function sameStyles(
  a: readonly CriticStyle[],
  b: readonly CriticStyle[],
): boolean {
  return a.every((mine) => {
    const other = b.find((s) => s.style === mine.style);
    return (
      other?.run === mine.run && sameRule(mine.photos, other?.photos ?? null)
    );
  });
}
