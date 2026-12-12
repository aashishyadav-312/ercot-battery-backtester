// Reads the node index once at start and moves the default year to its latest year. Kept apart from latestYear.ts so the
// scenario code that needs `latestYear()` does not pull in the price loader.
import { loadNodesIndex } from '../../v6/prices';
import { latestYear, latestYearOf, setLatestYear } from './latestYear';

/** Never rejects: with no index the fallback year stands. */
export async function initLatestYear(): Promise<number> {
  const y = latestYearOf(await loadNodesIndex().catch(() => null));
  if (y != null) setLatestYear(y);
  return latestYear();
}
