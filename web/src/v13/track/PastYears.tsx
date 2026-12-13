// "How past years compare" on Market > Track record (#/market/track): arbitrage revenue by calendar year at the five hubs. It is the one
// chart that stayed from Market > Trends (v13 removed the Trends view and its "Before and after RTC+B" chart). The chart has its own small
// controls, which start from the scenario's battery, and a one-line caveat. Data helpers: years.ts; chart options: yearCharts.ts.
import { useMemo, useState } from 'react';
import { Anchor, NativeSelect, SegmentedControl } from '@mantine/core';
import { FINDINGS } from '../../data/research';
import { degLabel, durLabel, usd } from '../../data/format';
import type { IndexRun } from '../../data/types';
import { ChartCard } from '../../v6/ui/ChartCard';
import { yearBarsOption, yearCsv } from './yearCharts';
import { degsIn, durationsIn, nearest, revenueByYear, type Basis } from './years';

/** A control that starts at `def` (read from the scenario) and keeps what the visitor picks. */
function useChoice<T>(def: T): [T, (v: T) => void] {
  const [picked, setPicked] = useState<T | null>(null);
  return [picked ?? def, setPicked];
}

function Pick({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return <NativeSelect label={label} size="sm" value={value} data={options} onChange={(e) => onChange(e.currentTarget.value)} style={{ minWidth: 140 }} />;
}

const durOptions = (ds: number[]) => ds.map((d) => ({ value: String(d), label: durLabel(d) }));
const degOptions = (ds: number[]) => ds.map((d) => ({ value: String(d), label: degLabel(d) }));

interface Common { index: IndexRun[]; durations: number[]; baseDur: number; baseDeg: number }

/** The chart with the scenario's battery as its start. */
export function PastYears({ index, durationH, degCost, strategy }: { index: IndexRun[]; durationH: number; degCost: number; strategy: Basis }) {
  const durations = durationsIn(index);
  const degs = degsIn(index);
  const baseDur = nearest(durations, durationH) ?? durations[0];
  const baseDeg = nearest(degs, degCost) ?? degs[0];
  return <RevenueByYear index={index} durations={durations} degs={degs} baseDur={baseDur} baseDeg={baseDeg} baseBasis={strategy} />;
}

function RevenueByYear({ index, durations, degs, baseDur, baseDeg, baseBasis }: Common & { degs: number[]; baseBasis: Basis }) {
  const [dur, setDur] = useChoice(baseDur);
  const [deg, setDeg] = useChoice(baseDeg);
  const [basis, setBasis] = useChoice<Basis>(baseBasis);
  const data = useMemo(() => revenueByYear(index, { durationH: dur, deg, basis }), [index, dur, deg, basis]);
  const decline = FINDINGS.find((f) => f.key === 'decline')!.n;
  return (
    <ChartCard
      title="Revenue by year at the five hubs"
      subtitle={`Arbitrage revenue of a ${durLabel(dur)} battery in each calendar year, $/kW-yr, with ${degLabel(deg)} wear.`}
      note={
        <>
          {basis === 'da' ? 'The day-ahead plan schedules on day-ahead prices and settles at real-time prices. ' : 'Perfect foresight is an upper bound. '}
          {data.partial.length ? `${data.partial.join(', ')} is year to date, scaled to 365 days. ` : ''}
          <Anchor href={`#/learn/findings?f=${decline}`} size="xs">Finding {decline}</Anchor> compares the same calendar window each year.
        </>
      }
      option={(t) => yearBarsOption(t, data, { unit: '$/kW-yr', format: (v) => usd(v, 1), axis: (v) => usd(v, 0) })}
      csv={() => yearCsv(data, basis === 'pf' ? 'revenue_usd_per_kw_yr_perfect_foresight' : 'revenue_usd_per_kw_yr_day_ahead_plan')}
      controls={
        <>
          <Pick label="Length" value={String(dur)} onChange={(v) => setDur(Number(v))} options={durOptions(durations)} />
          <Pick label="Wear cost" value={String(deg)} onChange={(v) => setDeg(Number(v))} options={degOptions(degs)} />
          <SegmentedControl aria-label="Strategy" size="sm" value={basis} onChange={(v) => setBasis(v as Basis)} data={[{ value: 'pf', label: 'Perfect foresight' }, { value: 'da', label: 'Day-ahead plan' }]} />
        </>
      }
    />
  );
}
