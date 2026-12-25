/**
 * Calls `act` for a "select all" that arrives without its keys: macOS's
 * Edit menu, which can also take Cmd+A before the page sees it, selects the
 * text of the whole page. The browser announces that as a selection that
 * starts at the body while no button is held (which would be a drag). When
 * `act` returns true no text is selected. Returns a function that stops it.
 */
export function onSelectAll(
  act: () => boolean,
  doc: Document = document,
): () => void {
  let pressed = false;
  const press = () => (pressed = true);
  const release = () => (pressed = false);
  const start = (e: Event) => {
    if (e.target === doc.body && !pressed && act()) e.preventDefault();
  };
  // Capturing: a tile that stops the event must not hide it.
  doc.addEventListener("pointerdown", press, true);
  doc.addEventListener("pointerup", release, true);
  doc.addEventListener("pointercancel", release, true);
  doc.addEventListener("selectstart", start);
  return () => {
    doc.removeEventListener("pointerdown", press, true);
    doc.removeEventListener("pointerup", release, true);
    doc.removeEventListener("pointercancel", release, true);
    doc.removeEventListener("selectstart", start);
  };
}
