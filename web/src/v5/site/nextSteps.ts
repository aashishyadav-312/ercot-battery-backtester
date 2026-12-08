// Where the site report sends a visitor next. Pure, so a test can check the address.
import { scenarioQuery } from '../../v6/scenario/scenario';
import type { Settings } from '../../v4/site/siteValue';

/** Markets at a node, for the report's year and battery length: `#/markets?loc=...`. The rest of the scenario takes its defaults. */
export function pricesHere(location: string, s: Pick<Settings, 'durationH' | 'year' | 'mode'>): string {
  const q = new URLSearchParams({ loc: location, dur: String(s.durationH), year: String(s.year), strat: s.mode === 'foresight' ? 'pf' : 'da' });
  return `#/markets?${scenarioQuery(q.toString())}`;
}
