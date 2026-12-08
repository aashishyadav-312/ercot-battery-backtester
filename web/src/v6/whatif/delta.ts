// The small chip on a KPI tile while a what-if is on: "-31% vs base". Pure functions.
import type { Run } from '../../data/types';

export type Unit = 'pct' | 'pts';

export interface Chip {
  text: string;
  /** The what-if value is lower, higher or the same as the base one. */
  dir: 'down' | 'up' | 'same';
}

/** Change from `base` to `value`: a percent of the base (default), or percentage points for a share. Null when it cannot be said. */
export function deltaChip(value: number | null | undefined, base: number | null | undefined, unit: Unit = 'pct'): Chip | null {
  if (value == null || base == null || !Number.isFinite(value) || !Number.isFinite(base)) return null;
  if (unit === 'pts') {
    const d = Math.round((value - base) * 100);
    return d === 0 ? { text: 'same as base', dir: 'same' } : { text: `${d > 0 ? '+' : '-'}${Math.abs(d)} pts vs base`, dir: d > 0 ? 'up' : 'down' };
  }
  if (base === 0) return value === 0 ? { text: 'same as base', dir: 'same' } : null;
  const d = Math.round(((value - base) / Math.abs(base)) * 100);
  return d === 0 ? { text: 'same as base', dir: 'same' } : { text: `${d > 0 ? '+' : '-'}${Math.abs(d).toLocaleString('en-US')}% vs base`, dir: d > 0 ? 'up' : 'down' };
}

/** The chips of the two totals and the six operating figures, from the what-if run and the base run. */
export function kpiChips(run: Run, base: Run | undefined) {
  if (!base) return null;
  const m = run.metrics;
  const b = base.metrics;
  return {
    pf: deltaChip(m.revenue_per_kw_year, b.revenue_per_kw_year),
    da: deltaChip(m.da_rt_revenue_per_kw_year, b.da_rt_revenue_per_kw_year),
    kept: deltaChip(m.capture_rate, b.capture_rate, 'pts'),
    cycles: deltaChip(m.cycles_per_year, b.cycles_per_year),
    buy: deltaChip(m.avg_charge_price, b.avg_charge_price),
    sell: deltaChip(m.avg_discharge_price, b.avg_discharge_price),
    spread: deltaChip(m.avg_spread_captured, b.avg_spread_captured),
    top10: deltaChip(m.top10_day_share, b.top10_day_share, 'pts'),
    losing: deltaChip(m.da_losing_days, b.da_losing_days),
  };
}
export type KpiChips = NonNullable<ReturnType<typeof kpiChips>>;
