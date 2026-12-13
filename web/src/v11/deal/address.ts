// The page's address: `#/battery/deal?loc=HB_NORTH&rd=2&tp=9.5&tt=7&hc=40&...`. Pure, so the round trip is testable.
// Every value that equals its default is left out, so a plain link stays short. A value that is missing, odd or out of bounds falls
// back to the default (or the nearest bound). `loc` and `rd` are always written, so a link names its node and battery length.
//
//   loc node  rd length (1, 2 or 4 h)  src range|my  rv my yearly revenue  tp toll $/kW-month  tt toll years
//   ck energy cost  pk power cost  om O&M  life  ac augmentation cost  ay augmentation year  fd fade %  dc decline %
//   hc lender haircut %  dt dscr tolled  d5 dscr P50  d9 dscr P90  tn tenor  br base rate %  st tolled spread bps  sm merchant spread bps
//   itc tax credit %  dr discount %  sz merchant test that sizes merchant debt (p50|p90; left out = the lesser of the two)  dk case the DSCR table shows
import { BATTERY_FIELDS, DEAL_PATH, DEFAULT_DUR, DEFAULT_LOC, DURATIONS, FIELDS, MY_REVENUE, SOURCES, type Dur, type Source } from './config';
import type { DebtKey } from './model';
import type { MerchantSizing } from './deal';

export interface DealParams {
  loc: string;
  rd: Dur;
  src: Source;
  /** "My numbers": yearly revenue, $/kW-yr. Null until typed (the page then starts from the node's P50). */
  rv: number | null;
  /** Toll offer, $/kW-month. Null until typed (the page then starts from the node's P90, finance.json toll.price). */
  tp: number | null;
  tt: number;
  ck: number; pk: number; om: number; life: number; ac: number; ay: number; fd: number; dc: number;
  hc: number; dt: number; d5: number; d9: number; tn: number; br: number; st: number; sm: number; itc: number; dr: number;
  /** Merchant test that sizes the merchant loan: the lesser of the two (default), or one alone. */
  sz: MerchantSizing;
  /** The debt case the DSCR table shows; null means the binding one. */
  dk: DebtKey | null;
}

type Numeric = 'tt' | 'ck' | 'pk' | 'om' | 'life' | 'ac' | 'ay' | 'fd' | 'dc' | 'hc' | 'dt' | 'd5' | 'd9' | 'tn' | 'br' | 'st' | 'sm' | 'itc' | 'dr';
interface Bound { min: number; max: number; def: number }
const B = BATTERY_FIELDS;
const F = FIELDS;
const b = (f: { min: number; max: number; default: number }): Bound => ({ min: f.min, max: f.max, def: f.default });
export const BOUNDS: Record<Numeric, Bound> = {
  tt: b(F.tollTerm), ck: { min: B.costPerKwh.min, max: B.costPerKwh.max, def: B.costPerKwh.def },
  pk: { min: B.powerCostPerKw.min, max: B.powerCostPerKw.max, def: B.powerCostPerKw.def },
  om: { min: B.omPerKwYr.min, max: B.omPerKwYr.max, def: B.omPerKwYr.def },
  life: { min: B.lifeYears.min, max: B.lifeYears.max, def: B.lifeYears.def },
  ac: { min: B.augCostPerKwh.min, max: B.augCostPerKwh.max, def: B.augCostPerKwh.def },
  ay: { min: B.augYear.min, max: B.augYear.max, def: B.augYear.def },
  fd: { min: B.fadePct.min, max: B.fadePct.max, def: B.fadePct.def },
  dc: { min: B.declinePct.min, max: B.declinePct.max, def: B.declinePct.def },
  hc: b(F.haircutPct), dt: b(F.dscrTolled), d5: b(F.dscrP50), d9: b(F.dscrP90), tn: b(F.tenor), br: b(F.baseRatePct),
  st: b(F.spreadTolledBps), sm: b(F.spreadMerchantBps), itc: b(F.itcPct), dr: b(F.discountPct),
};
const NUMERIC = Object.keys(BOUNDS) as Numeric[];
const INTEGER = new Set<Numeric>(['tt', 'life', 'ay', 'tn']);

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const query = (hash: string): URLSearchParams => new URLSearchParams(hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '');
const read = (q: URLSearchParams, k: string): number => {
  const raw = q.get(k);
  return raw === null || raw.trim() === '' ? NaN : Number(raw);
};
const optional = (q: URLSearchParams, k: string, lo: number, hi: number): number | null => {
  const v = read(q, k);
  return Number.isFinite(v) ? clamp(v, lo, hi) : null;
};

/** Reads the parameters from a hash. `rd` falls back to an old Economics link's `dur` when that is 1, 2 or 4. */
export function readParams(hash: string): DealParams {
  const q = query(hash);
  const durOf = (k: string) => (DURATIONS as readonly number[]).includes(Number(q.get(k))) ? (Number(q.get(k)) as Dur) : null;
  const num = {} as Record<Numeric, number>;
  for (const k of NUMERIC) {
    const v = read(q, k);
    const bd = BOUNDS[k];
    const c = Number.isFinite(v) ? clamp(v, bd.min, bd.max) : bd.def;
    num[k] = INTEGER.has(k) ? Math.round(c) : c;
  }
  const dk = q.get('dk');
  return {
    loc: q.get('loc')?.trim() || DEFAULT_LOC,
    rd: durOf('rd') ?? durOf('dur') ?? DEFAULT_DUR,
    src: (SOURCES as readonly string[]).includes(q.get('src') ?? '') ? (q.get('src') as Source) : 'range',
    rv: optional(q, 'rv', MY_REVENUE.min, MY_REVENUE.max),
    tp: optional(q, 'tp', F.tollPrice.min, F.tollPrice.max),
    sz: q.get('sz') === 'p50' || q.get('sz') === 'p90' ? (q.get('sz') as MerchantSizing) : 'min',
    dk: dk === 'tolled' || dk === 'p50' || dk === 'p90' ? dk : null,
    ...num,
  };
}

const text = (v: number) => String(Math.round(v * 1e6) / 1e6);

/** The hash for a set of parameters. */
export function paramsHash(p: DealParams): string {
  const q = new URLSearchParams({ loc: p.loc, rd: String(p.rd) });
  if (p.src !== 'range') q.set('src', p.src);
  if (p.src === 'my' && p.rv !== null) q.set('rv', text(p.rv));
  if (p.tp !== null) q.set('tp', text(p.tp));
  for (const k of NUMERIC) if (Math.abs(p[k] - BOUNDS[k].def) > 1e-9) q.set(k, text(p[k]));
  if (p.sz !== 'min') q.set('sz', p.sz);
  if (p.dk) q.set('dk', p.dk);
  return `#/${DEAL_PATH}?${q}`;
}

/** The hash a node report's "Check a deal" button opens: the node and the battery length, nothing else. */
export const dealHash = (loc: string, rd: Dur): string => `#/${DEAL_PATH}?${new URLSearchParams({ loc, rd: String(rd) })}`;

export const clampField = (k: Numeric, v: number): number => clamp(INTEGER.has(k) ? Math.round(v) : v, BOUNDS[k].min, BOUNDS[k].max);
