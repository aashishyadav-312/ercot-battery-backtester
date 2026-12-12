// The year every page opens on: the latest year in the node price index (`prices/nodes/index.json`). Today that is 2026, to date.
// The index is read once at start (`initLatestYear`, in initYear.ts); until then, and on a site with no shared data, `FALLBACK_YEAR` stands in.
// Nothing else pins a year, so a refresh that adds 2027 moves the whole site without a code change.

/** The part of the node index this file reads (see v6/prices NodesIndex). */
type IndexWithYears = { years?: Record<string, unknown> };

/** Used before the node index has been read, and when it cannot be read. Bump it when a new year starts. */
export const FALLBACK_YEAR = 2026;

let year = FALLBACK_YEAR;
const listeners = new Set<(y: number) => void>();

/** The year pages open on. */
export const latestYear = (): number => year;

/** Latest year in a node index, or null when it lists none. */
export function latestYearOf(index: IndexWithYears | null | undefined): number | null {
  const ys = Object.keys(index?.years ?? {}).map(Number).filter((y) => Number.isInteger(y) && y > 2000 && y < 2100);
  return ys.length ? Math.max(...ys) : null;
}

/** Tells the app to read the address again when the latest year turns out to differ from the fallback. Returns the unsubscribe. */
export function onLatestYear(fn: (y: number) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setLatestYear(y: number): void {
  if (y === year) return;
  year = y;
  listeners.forEach((fn) => fn(y));
}

/** Tests only. */
export function resetLatestYearForTests(): void {
  year = FALLBACK_YEAR;
  listeners.clear();
}
