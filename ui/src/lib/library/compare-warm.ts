/** Images made at the same time; the backend renders each in about 0.1 s. */
const AT_ONCE = 4;

/** Loads one image; resolves when it has loaded or failed. */
export type Load = (url: string) => Promise<void>;

/** An `<img>` that is not in the page loads without being decoded. */
const loadInImage: Load = (url) =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = img.onerror = () => resolve();
    img.src = url;
  });

/**
 * Has the previews of a comparison made ahead, a few at a time, in the
 * order given: a photo's first preview takes a moment, which would hold up
 * the first flip through a series. Returns a function that stops after the
 * images under way.
 */
export function warmPreviews(
  urls: readonly string[],
  load: Load = loadInImage,
): () => void {
  let next = 0;
  let stopped = false;
  const work = async () => {
    while (!stopped && next < urls.length) await load(urls[next++]!);
  };
  for (let k = 0; k < Math.min(AT_ONCE, urls.length); k++) void work();
  return () => (stopped = true);
}

/** `items` from `start` on, then those before it. */
export function startingAt<T>(items: readonly T[], start: number): T[] {
  const at = Math.max(0, start);
  return [...items.slice(at), ...items.slice(0, at)];
}
