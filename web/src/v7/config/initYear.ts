// Moves the default year to the latest year with prices, once at start. Kept apart from latestYear.ts so the scenario code that needs
// `latestYear()` does not pull in the price loader. meta.json (a few hundred bytes, read by every page anyway) names the last day
// with prices; the node index (about 200 kB) is read only when meta.json cannot say, so Home does not download it.
import { loadNodesIndex } from '../../v6/prices';
import { loadMeta } from '../data/live';
import { latestYear, latestYearOf, setLatestYear } from './latestYear';

/** Never rejects: with no meta.json and no index the fallback year stands. */
export async function initLatestYear(): Promise<number> {
  const through = (await loadMeta().catch(() => undefined))?.through?.prices;
  const fromMeta = typeof through === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(through) ? Number(through.slice(0, 4)) : null;
  const y = fromMeta ?? latestYearOf(await loadNodesIndex().catch(() => null));
  if (y != null) setLatestYear(y);
  return latestYear();
}
