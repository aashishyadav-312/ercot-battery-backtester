import { useCallback, useEffect, useState } from 'react';
import { formQuery, parseForm, type CustomForm } from '../../custom/params';
import { parseWhatIf, whatIfQuery, type WhatIf } from '../solve/whatif';
import { pathOf, resolveHash } from '../../shell/route';
import { hashQuery, scenarioQuery } from './scenario';

/** The query now in the address. Follows hash changes (Back, links, other components). */
export function useHashQuery(): string {
  const [q, setQ] = useState(() => hashQuery(window.location.hash));
  useEffect(() => {
    const on = () => setQ(hashQuery(window.location.hash));
    on();
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return q;
}

const SCENARIO_KEYS = ['loc', 'year', 'from', 'to', 'mw', 'dur', 'rte', 'deg', 'soc', 'strat', 'ws', 'wd', 'cmp'];

/**
 * Write a new scenario into the address of the page that is open, keeping every parameter that is not part of the scenario
 * (`date`, `b`, `mode`, ...). Adds a history entry, so Back returns to the previous scenario.
 */
export function writeScenario(form: CustomForm, whatIf?: WhatIf): void {
  const route = resolveHash(window.location.hash);
  const current = new URLSearchParams(route.query);
  const q = new URLSearchParams(formQuery(form));
  for (const [k, v] of Object.entries(whatIf ? whatIfQuery(whatIf) : {})) q.set(k, v);
  const cmp = current.get('cmp');
  if (cmp) q.set('cmp', cmp);
  const next = new URLSearchParams(scenarioQuery(q.toString()));
  for (const [k, v] of current) if (!SCENARIO_KEYS.includes(k)) next.set(k, v);
  window.location.hash = `#/${pathOf(route.page)}?${next}`;
}

/** The scenario in the address, read the way every page reads it: `parseForm` and `parseWhatIf`. */
export function useScenario(): { form: CustomForm; whatIf: WhatIf; query: string; set: (patch: Partial<CustomForm>) => void } {
  const query = useHashQuery();
  const form = parseForm(query, []);
  const whatIf = parseWhatIf(query);
  const set = useCallback((patch: Partial<CustomForm>) => {
    const now = hashQuery(window.location.hash);
    writeScenario({ ...parseForm(now, []), ...patch }, parseWhatIf(now));
  }, []);
  return { form, whatIf, query, set };
}
