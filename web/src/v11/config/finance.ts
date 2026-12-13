// Finance conventions for the Deal check (v11): haircut, coverage ratios, tenor, rates, tax and toll terms. The data lives in
// finance.json so every entry carries its source and date; Steps 1 and 2 import from here, never the JSON directly.
// Plan: docs/PLAN_V11.md.
import raw from './finance.json';

export const FINANCE = raw;
export type FinanceConfig = typeof raw;

export const FIN_CAVEAT = raw.caveat;
export const FIN_HAIRCUT = raw.merchantHaircut;
export const FIN_COVERAGE = raw.coverage;
export const FIN_DEBT = raw.debt;
export const FIN_TAX = raw.tax;
export const FIN_TOLL = raw.toll;
export const FIN_RETURNS = raw.returns;
export const FIN_MODEL = raw.model;
export const FIN_FIELDS = raw.inputs.fields;

/** Every entry that has a source, as `[path, entry]`, for the "where these numbers come from" box and the tests. */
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
