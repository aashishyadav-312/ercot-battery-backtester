// The page's address: `#/battery/large-load?loc=HB_NORTH&lmw=100&fmw=25&bh=4&bs=0.5&cov=0.95&trig=h177&rf=25&as=0&vom=100000&wait=24&year=2026`.
// Pure, so the round trip is testable. Defaults and bounds come from config; a value that is missing, odd or out of bounds falls back
// to the default (or the nearest bound). A value equal to its default is left out of the address, so a plain link stays short.
//
//   trig  `h<N>`: the top N hours of the year (default), or `p<N>`: real-time price of N $/MWh or more.
import { LL_FIELDS } from '../config/largeload';
import type { Trigger } from '../sizing/curtail';
import { DEFAULT_TRIGGER } from '../sizing/curtail';
import { DEFAULT_LOC, LARGE_LOAD_PATH } from './config';

export interface LargeLoadParams {
  loc: string;
  /** The year the animation and the earnings use; null means the latest year on file. */
  year: number | null;
  lmw: number;
  fmw: number;
  bh: number;
  bs: number;
  cov: number;
  trig: Trigger;
  rf: number;
  as: boolean;
  vom: number;
  wait: number;
}

type Numeric = 'lmw' | 'fmw' | 'bh' | 'bs' | 'cov' | 'rf' | 'vom' | 'wait';
const F = LL_FIELDS;
const BOUNDS: Record<Numeric, { min: number; max: number; def: number }> = {
  lmw: { min: F.lmw.min, max: F.lmw.max, def: F.lmw.default },
  fmw: { min: F.fmw.min, max: F.fmw.max, def: F.fmw.default },
  bh: { min: F.bh.min, max: F.bh.max, def: F.bh.default },
  bs: { min: F.bs.min, max: F.bs.max, def: F.bs.default },
  cov: { min: F.cov.min, max: F.cov.max, def: F.cov.default },
  rf: { min: 0, max: 100, def: F.rf.default },
  vom: { min: F.vom.min, max: F.vom.max, def: F.vom.default },
  wait: { min: F.wait.min, max: F.wait.max, def: F.wait.default },
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const query = (hash: string): URLSearchParams => new URLSearchParams(hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '');
const fieldOf = (q: URLSearchParams, k: Numeric): number => {
  const raw = q.get(k);
  const v = raw === null || raw.trim() === '' ? NaN : Number(raw);
  const b = BOUNDS[k];
  return Number.isFinite(v) ? clamp(v, b.min, b.max) : b.def;
};

export function readTrigger(raw: string | null): Trigger {
  const m = /^([hp])(\d+(?:\.\d+)?)$/.exec((raw ?? '').trim());
  if (!m) return DEFAULT_TRIGGER;
  const n = Number(m[2]);
  if (m[1] === 'h') return { mode: 'topHours', hours: clamp(Math.round(n), F.trig.minTopHours, F.trig.maxTopHours) };
  return { mode: 'price', usdPerMwh: clamp(n, F.trig.minUsdPerMwh, F.trig.maxUsdPerMwh) };
}
export const triggerText = (t: Trigger): string => (t.mode === 'topHours' ? `h${t.hours}` : `p${t.usdPerMwh}`);
const isDefaultTrigger = (t: Trigger) => t.mode === 'topHours' && t.hours === F.trig.defaultTopHours;

/** Reads the parameters from a hash. The firm grid never exceeds the load. */
export function readParams(hash: string): LargeLoadParams {
  const q = query(hash);
  const lmw = fieldOf(q, 'lmw');
  const year = Number(q.get('year'));
  return {
    loc: q.get('loc')?.trim() || DEFAULT_LOC,
    year: Number.isInteger(year) && year > 2000 && year < 2100 ? year : null,
    lmw,
    fmw: Math.min(fieldOf(q, 'fmw'), lmw),
    bh: fieldOf(q, 'bh'),
    bs: fieldOf(q, 'bs'),
    cov: fieldOf(q, 'cov'),
    trig: readTrigger(q.get('trig')),
    rf: fieldOf(q, 'rf'),
    as: q.get('as') === '1',
    vom: fieldOf(q, 'vom'),
    wait: fieldOf(q, 'wait'),
  };
}

/** The hash for a set of parameters. `loc` is always written, so a link names its node; the rest only when they differ from the default. */
export function paramsHash(p: LargeLoadParams): string {
  const q = new URLSearchParams({ loc: p.loc });
  if (p.year !== null) q.set('year', String(p.year));
  (['lmw', 'fmw', 'bh', 'bs', 'cov', 'rf', 'vom', 'wait'] as Numeric[]).forEach((k) => {
    if (p[k] !== BOUNDS[k].def) q.set(k, String(p[k]));
  });
  if (!isDefaultTrigger(p.trig)) q.set('trig', triggerText(p.trig));
  if (p.as) q.set('as', '1');
  return `#/${LARGE_LOAD_PATH}?${q}`;
}

/** The numeric field bounds, for the inputs. */
export const fieldBounds = (k: Numeric) => BOUNDS[k];
