// Rules, costs and input defaults for the Large load sizer (v10). The data lives in largeload.json so every entry carries its
// source and date; Steps 2 and 3 import from here, never the JSON directly. Plan: docs/PLAN_V10.md.
import raw from './largeload.json';

export const LARGE_LOAD = raw;
export type LargeLoadConfig = typeof raw;

export const LL_FIELDS = raw.inputs.fields;
export const LL_COSTS = raw.costs;
export const LL_RULES = raw.rules;
export const LL_PROXY = raw.curtailmentProxy;
export const LL_FOURCP = raw.fourCp.ratePerKwPer4cp;
export const LL_FRAME = raw.frame;

/** Every entry that has a source, as `[path, entry]`, for the rules box and the tests. */
export function sourcedEntries(): Array<[string, Record<string, unknown>]> {
  const out: Array<[string, Record<string, unknown>]> = [];
  const walk = (node: unknown, path: string) => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return;
    const o = node as Record<string, unknown>;
    if ('source' in o || 'sources' in o) out.push([path, o]);
    for (const [k, v] of Object.entries(o)) walk(v, path ? `${path}.${k}` : k);
  };
  walk(raw, '');
  return out;
}
