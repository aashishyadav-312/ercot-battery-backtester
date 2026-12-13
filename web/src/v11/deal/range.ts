// The node's range for the Deal page: the same report file, the same month-block resampling and the same seed as the node report
// (v7/range), so the numbers on the two pages agree to the cent. Plan strategy: the day-ahead plan settled in real time.
import { useMemo } from 'react';
import { reportPath } from '../../v7/report/config';
import { useLive } from '../../v7/data/live';
import { valuesFromReport, type Dur, type RangeReport } from '../../v7/range/monthly';
import { monthBlockRange } from '../../v7/range/ranges';
import type { DealRange } from './deal';

export type RangeState =
  | { status: 'loading' }
  /** No report file for this node (or no shared data on this site). */
  | { status: 'missing'; reason: string }
  /** A report, but too little history for a range at this battery length. */
  | { status: 'thin' }
  | { status: 'ready'; range: DealRange & { totals: ArrayLike<number> }; years: number[]; through?: string; hub?: string };

export function useDealRange(code: string, dur: Dur): RangeState {
  const { data, error, loading } = useLive<RangeReport>(code ? reportPath(code) : null);
  return useMemo<RangeState>(() => {
    if (loading) return { status: 'loading' };
    if (error || !data) return { status: 'missing', reason: error ?? 'No report.' };
    const r = monthBlockRange(valuesFromReport(data, dur, 'plan'));
    if (!r) return { status: 'thin' };
    return { status: 'ready', range: { p90: r.p90, p50: r.p50, p10: r.p10, totals: r.totals }, years: r.years, through: data.through, hub: data.hub };
  }, [data, error, loading, dur]);
}
