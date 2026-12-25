/** The ways to look at a photo that cover the timeline: the loupe, the
 * comparison with a pinned pick, and Picturesque's original one. */
export type PhotoView = "preview" | "compare" | "classic";

/** The view a key opens from any of them: V, C and Shift+C. */
export function viewForKey(
  e: Pick<KeyboardEvent, "key" | "shiftKey">,
): PhotoView | undefined {
  const key = e.key.toLowerCase();
  if (key === "v" && !e.shiftKey) return "preview";
  if (key === "c") return e.shiftKey ? "classic" : "compare";
  return undefined;
}
