// Earnings by reserve floor: stacked bars from the solver pool (energy, ancillary when allowed, 4CP avoided), the battery's yearly
// capital charge as a line to read them against, and a table of how much of the curtailed load each floor could serve.
import { useMemo } from 'react';
import { Skeleton } from '@mantine/core';
import { num, pct } from '../../data/format';
import { ChartCard } from '../../v6/ui/ChartCard';
import { crf, mid } from '../sizing';
import { DEFAULTS } from '../../data/economics';
import { LL_COSTS } from '../config/largeload';
import { earningsOption } from './charts';
import { EARNINGS_NOTE, FOURCP_NOTE } from './config';
import type { EarningsState } from './hooks';
import { floorTotal, servedShare, shareOfCapital, type FloorResult } from './model';
import type { Size } from '../sizing';
import classes from './LargeLoad.module.css';

const mUsd = (v: number): string => {
  const s = num(Math.abs(v) / 1_000_000, Math.abs(v) >= 10_000_000 ? 0 : 1);
  return `${v < 0 && /[1-9]/.test(s) ? '−' : ''}$${s}M`;
};

/** The battery's yearly capital charge at the middle of the cost range, $ a year (the same one the verdict uses). */
export const capitalChargeUsdYr = (size: Size): number =>
  size.mwh * 1000 * mid(LL_COSTS.battery.lowUsdPerKwh, LL_COSTS.battery.highUsdPerKwh) * crf(DEFAULTS.discountRate, DEFAULTS.lifeYears);

export function Earnings({ state, size, year, picked, withAncillary, locLabel }: { state: EarningsState; size: Size; year: number | null; picked: number; withAncillary: boolean; locLabel: string }) {
  const floors: FloorResult[] = useMemo(() => [...state.floors.values()].sort((a, b) => a.rf - b.rf), [state.floors]);
  const capital = capitalChargeUsdYr(size);
  const option = useMemo(
    () => earningsOption({ floors, capitalUsdYr: capital, capitalLabel: 'Battery capital charge a year', picked, withAncillary }),
    [floors, capital, picked, withAncillary],
  );
  if (state.status === 'idle') return <p className={classes.notice} data-testid="earn-idle">Earnings need a battery to run. Set a load above the firm grid, or a backup requirement.</p>;
  if (state.status === 'error') return <p className={classes.notice} role="alert" data-testid="earn-error">The earnings run failed: {state.error}</p>;
  const loading = state.status === 'loading';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="earnings">
      {loading && (
        <div role="progressbar" aria-label="Solving each reserve floor" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(state.progress * 100)} className={classes.progress}>
          <div className={classes.progressBar} style={{ width: `${Math.round(state.progress * 100)}%` }} />
        </div>
      )}
      {floors.length === 0 ? <Skeleton h={300} radius="lg" aria-busy="true" /> : (
        <ChartCard
          title={`Earnings by reserve floor, ${locLabel} ${year ?? ''}`}
          subtitle="What the battery earns a year at each reserve floor, against what it costs a year to own."
          note={`${EARNINGS_NOTE} ${FOURCP_NOTE}`}
          option={option}
          height={320}
          csv={() => floors.map((f) => ({ reserve_floor_pct: f.rf, energy_usd_yr: Math.round(f.energyUsd), ancillary_usd_yr: Math.round(f.ancillaryUsd), fourcp_avoided_usd_yr: Math.round(f.fourCpUsd), total_usd_yr: Math.round(floorTotal(f)), load_served_share: Math.round(servedShare(f) * 1000) / 1000 }))}
        />
      )}
      {floors.length > 0 && (
        <div className={classes.tableWrap}>
          <table className={classes.table} data-testid="earn-table">
            <thead><tr><th scope="col">Reserve floor</th><th scope="col">Earnings a year</th><th scope="col">Share of capital charge</th><th scope="col">Curtailed load served</th></tr></thead>
            <tbody>
              {floors.map((f) => (
                <tr key={f.rf} data-picked={f.rf === picked || undefined}>
                  <th scope="row" style={{ fontFamily: 'inherit', letterSpacing: 0, textTransform: 'none', color: 'inherit', fontSize: 'inherit', fontWeight: 'inherit' }}>{f.rf}%</th>
                  <td>{mUsd(floorTotal(f))}</td>
                  <td>{capital > 0 ? pct(shareOfCapital(floorTotal(f), capital)) : '–'}</td>
                  <td>{pct(servedShare(f))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {state.notes.map((n) => <p key={n} className={classes.note} role="note">{n}</p>)}
    </div>
  );
}
