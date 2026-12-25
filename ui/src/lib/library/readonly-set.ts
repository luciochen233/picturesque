/**
 * A set that is replaced on every change and never changed in place. It
 * needs no `SvelteSet`, which is too slow to fill with the tens of
 * thousands of photos of a library.
 */
export function readonlySet<T>(items: Iterable<T> = []): ReadonlySet<T> {
  return new Set(items);
}
