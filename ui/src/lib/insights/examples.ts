import type { ImageSize, Issue } from "../api";
import type { MessageKey } from "../i18n";

/** A photo in a row of examples. */
export interface ExamplePhoto {
  id: number;
  /** What its critique says, where the row is about that. */
  rating?: number;
  summary?: string;
}

/** A photo of a row to show enlarged. */
export interface Enlarged {
  /** What the row is about. */
  name: string;
  photos: readonly ExamplePhoto[];
  /** Which of them. */
  at: number;
  /** The thumbnail it was opened from, which gets the focus back. */
  from: HTMLElement;
}

/** The address of a photo's image. */
export type ImageSrc = (photoId: number, size: ImageSize) => string;

export const byId = (id: number): ExamplePhoto => ({ id });

export const percent = (share: number) => `${Math.round(share * 100)}%`;

export const ISSUES = {
  exposure: "critique.issue.exposure",
  focus: "critique.issue.focus",
  composition: "critique.issue.composition",
  noise: "critique.issue.noise",
  colour: "critique.issue.colour",
  horizon: "critique.issue.horizon",
  light: "critique.issue.light",
  timing: "critique.issue.timing",
  other: "insights.other",
  overexposed: "critique.issue.overexposed",
  underexposed: "critique.issue.underexposed",
  missed_focus: "critique.issue.missed_focus",
  motion_blur: "critique.issue.motion_blur",
  subject_placement: "critique.issue.subject_placement",
  subject_cut_off: "critique.issue.subject_cut_off",
  busy_background: "critique.issue.busy_background",
} as const satisfies Record<Issue, MessageKey>;
