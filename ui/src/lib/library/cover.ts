/** Views that cover the page, now open. */
let open = 0;

/**
 * Darkens the page behind a dark view that covers it, until the returned
 * function is called: macOS colours the title bar like the top of the page,
 * and at times looks behind the view. (A `:has()` rule needs no code, but with
 * one the library stayed dark in the Mac app after a view had closed.)
 */
export function coverPage(): () => void {
  const { classList } = document.documentElement;
  open += 1;
  classList.add("covered");
  return () => {
    open -= 1;
    if (open === 0) classList.remove("covered");
  };
}
