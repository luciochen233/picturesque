import type { CriticPreset } from "../api";

/**
 * The critique style chosen in the large view, kept from photo to photo.
 * `null` until the user chooses: then each photo shows the first critique
 * it has, the main style's when there is one.
 */
export const critiqueStyle = $state<{ chosen: CriticPreset | null }>({
  chosen: null,
});
