// Markets > Trends (#/markets/trends): how prices and battery value moved from year to year. Five charts, each with its own small
// controls (they start from the scenario's battery) and a one-line caveat. The data helpers are in trends.ts and data/research.ts.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, Anchor, NativeSelect, SegmentedControl, Skeleton, Stack, Text } from '@mantine/core';
import { CardHeadingLevel } from '../../components/Card';
import { PageHeader } from '../../pages/RunHeader';
import { describeFleetRevenue } from '../../data/context';
import { FINDINGS } from '../../data/research';
import { degLabel, durLabel, fmtDate, num, pct, usd } from '../../data/format';
import { loadRtcb } from '../../data/loader';
import { locName } from '../../data/site';
import type { IndexRun, Rtcb } from '../../data/types';
import { useContextData } from '../../hooks';
import { useApp, useRuns } from '../../state';
import { AS_UPPER_BOUND_NOTE, RTCB_GO_LIVE, STACK_DURATIONS } from '../../v4/config';
import { buildStackOption } from '../../v4/StackByYear';
import { FixtureBanner } from '../../v4/Parts';
import { yearStacks, stackCsv, isUpperBoundYear } from '../../v4/stack';
import { useStackSet } from '../../v4/useStack';
import { ScenarioBar } from '../scenario/ScenarioBar';
import { useScenario } from '../scenario/useScenario';
import { ChartCard } from '../ui/ChartCard';
import { fleetCsv, fleetOption, rtcbCsv, rtcbOption, yearBarsOption, yearCsv } from './trendCharts';
import { degsIn, durationsIn, fleetRevenue, nearest, revenueByYear, runFiles, rtcbPair, topTenShareByYear, trendPlaces, type Basis } from './trends';

/** A control that starts at `def` (read from the scenario) and keeps what the visitor picks. */
function useChoice<T>(def: T): [T, (v: T) => void] {
  const [picked, setPicked] = useState<T | null>(null);
  return [picked ?? def, setPicked];
}

const place = (code: string) => (code.startsWith('HB_') ? `${locName(code)} (${code})` : code);

function Pick({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return <NativeSelect label={label} size="sm" value={value} data={options} onChange={(e) => onChange(e.currentTarget.value)} style={{ minWidth: 140 }} />;
}

const waiting = (h = 320) => <Skeleton h={h} radius="lg" aria-busy="true" />;
const missing = (title: string, text: string) => <Alert color="yellow" title={title} role="status">{text}</Alert>;

function useRtcb(): { rtcb?: Rtcb; error?: string } {
  const [state, setState] = useState<{ rtcb?: Rtcb; error?: string }>({});
  useEffect(() => {
    let live = true;
    loadRtcb().then((rtcb) => live && setState({ rtcb })).catch((e) => live && setState({ error: String(e) }));
    return () => { live = false; };
  }, []);
  return state;
}

export default function TrendsPage() {
  const { index, error } = useApp();
  const { form } = useScenario();
  return (
    <CardHeadingLevel.Provider value={2}>
      <Stack gap="lg">
        <PageHeader title="Trends">
          <Text c="dimmed" maw={760} lh={1.55}>
            How battery arbitrage value changed from year to year, and what moved alongside it. Backtests on past prices, not a forecast.
          </Text>
        </PageHeader>
        <ScenarioBar />
        {error ? missing('Could not load the results', error) : !index ? <>{waiting()}{waiting()}</> : <TrendCards index={index} location={form.location} durationH={form.durationH} degCost={form.degCost} strategy={form.strategy} />}
      </Stack>
    </CardHeadingLevel.Provider>
  );
}

interface CardsProps { index: IndexRun[]; location: string; durationH: number; degCost: number; strategy: Basis }

export function TrendCards({ index, location, durationH, degCost, strategy }: CardsProps) {
  const durations = durationsIn(index);
  const degs = degsIn(index);
  const places = trendPlaces(location);
  const baseDur = nearest(durations, durationH) ?? durations[0];
  const baseDeg = nearest(degs, degCost) ?? degs[0];
  return (
    <Stack gap="lg">
      <RevenueByYear index={index} durations={durations} degs={degs} baseDur={baseDur} baseDeg={baseDeg} baseBasis={strategy} />
      <FleetCard index={index} durations={durations} places={places} baseDur={baseDur} baseDeg={baseDeg} baseLocation={location} />
      <RtcbCard index={index} durations={durations} places={places} baseDur={baseDur} baseDeg={baseDeg} baseLocation={location} />
      <StackCard places={places} baseLocation={location} baseDur={nearest([...STACK_DURATIONS], durationH) ?? STACK_DURATIONS[0]} />
      <TopTenCard index={index} durations={durations} degs={degs} baseDur={baseDur} baseDeg={baseDeg} />
    </Stack>
  );
}

const durOptions = (ds: number[]) => ds.map((d) => ({ value: String(d), label: durLabel(d) }));
const degOptions = (ds: number[]) => ds.map((d) => ({ value: String(d), label: degLabel(d) }));
const placeOptions = (ps: string[]) => ps.map((p) => ({ value: p, label: place(p) }));

// ------------------------------------------------------------ 1. revenue by year

interface Common { index: IndexRun[]; durations: number[]; baseDur: number; baseDeg: number }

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

// ------------------------------------------------------------ 2. fleet and revenue

function FleetCard({ index, durations, places, baseDur, baseDeg, baseLocation }: Common & { places: string[]; baseLocation: string }) {
  const [where, setWhere] = useChoice(baseLocation);
  const [dur, setDur] = useChoice(baseDur);
  const files = useMemo(() => runFiles(index, where, dur, baseDeg), [index, where, dur, baseDeg]);
  const { runs, loading, error } = useRuns(files.map((f) => f.file));
  const ctx = useContextData();
  const points = useMemo(() => (runs && ctx.data ? fleetRevenue(runs, ctx.data.fleet.monthly) : undefined), [runs, ctx.data]);
  const sentence = useMemo(() => (points ? describeFleetRevenue(points) : undefined), [points]);
  const partial = runs?.some((r) => r?.metrics.annualized);
  const controls = (
    <>
      <Pick label="Place" value={where} onChange={setWhere} options={placeOptions(places)} />
      <Pick label="Length" value={String(dur)} onChange={(v) => setDur(Number(v))} options={durOptions(durations)} />
    </>
  );
  const subtitle = `Bars: monthly arbitrage revenue at ${locName(where)}, ${durLabel(dur)}, ${degLabel(baseDeg)} wear. Line: batteries installed in ERCOT at month end.`;
  if (error || ctx.error) return missing('Could not load the fleet series', error ?? ctx.error ?? '');
  if (!files.some((f) => f.file)) return <ChartMissing title="Revenue and the battery fleet" subtitle={subtitle} controls={controls} what={`No results for ${where} at ${durLabel(dur)}.`} />;
  if (loading || !points) return waiting();
  return (
    <ChartCard
      title="Revenue and the battery fleet"
      subtitle={subtitle}
      note={
        <>
          {sentence} {ctx.data && `Fleet: ${ctx.data.fleet.source}, ${ctx.data.fleet.filter}; as of ${ctx.data.fleet.as_of}.`}
          {partial ? ' The latest year is year to date.' : ''}
        </>
      }
      option={(t) => fleetOption(t, points)}
      csv={() => fleetCsv(points)}
      controls={controls}
    />
  );
}

/** A card with its controls and a plain "nothing here" line, so the visitor can pick another place. */
function ChartMissing({ title, subtitle, controls, what }: { title: string; subtitle: string; controls: ReactNode; what: string }) {
  return (
    <ChartCard title={title} subtitle={subtitle} option={{ series: [] }} controls={controls} note={what} height={120} />
  );
}

// ------------------------------------------------------------ 3. before and after RTC+B

function RtcbCard({ durations, places, baseDur, baseDeg, baseLocation }: Common & { places: string[]; baseLocation: string }) {
  const [where, setWhere] = useChoice(baseLocation);
  const [dur, setDur] = useChoice(baseDur);
  const { rtcb, error } = useRtcb();
  const pair = rtcb ? rtcbPair(rtcb, where, dur, baseDeg) : null;
  const controls = (
    <>
      <Pick label="Place" value={where} onChange={setWhere} options={placeOptions(places)} />
      <Pick label="Length" value={String(dur)} onChange={(v) => setDur(Number(v))} options={durOptions(durations)} />
    </>
  );
  const subtitle = `Revenue of a ${durLabel(dur)} battery at ${locName(where)} on the same calendar days before and after RTC+B, $/kW, ${degLabel(baseDeg)} wear.`;
  if (error) return missing('Could not load the RTC+B study', error);
  if (!rtcb) return waiting();
  if (!pair) return <ChartMissing title="Before and after RTC+B" subtitle={subtitle} controls={controls} what={`The RTC+B study has no ${durLabel(dur)} run for ${where}. Pick another place or length.`} />;
  const win = (w: { start: string; end: string }) => `${fmtDate(w.start)} to ${fmtDate(w.end)}`;
  return (
    <ChartCard
      title="Before and after RTC+B"
      subtitle={subtitle}
      note={
        <>
          RTC+B went live {fmtDate(rtcb.meta.after.start || RTCB_GO_LIVE)}. Matched days: {num(pair.days)} (before {win(rtcb.meta.before)}; after {win(rtcb.meta.after)}).
          {pair.capture.before != null && pair.capture.after != null && ` What the day-ahead plan kept of perfect foresight went from ${pct(pair.capture.before)} to ${pct(pair.capture.after)}.`}
          {' '}This shows what changed, not why: the build-out of batteries also flattens price spreads.
        </>
      }
      option={(t) => rtcbOption(t, pair)}
      csv={() => rtcbCsv(pair)}
      controls={controls}
    />
  );
}

// ------------------------------------------------------------ 4. revenue stack

function StackCard({ places, baseLocation, baseDur }: { places: string[]; baseLocation: string; baseDur: number }) {
  const [where, setWhere] = useChoice(baseLocation);
  const [dur, setDur] = useChoice(baseDur);
  const { set, loading } = useStackSet(dur, undefined, true);
  const years = useMemo(() => (set ? yearStacks(where, set) : []), [set, where]);
  const files = set ? [...set.realistic.values(), ...set.foresight.values()] : [];
  const controls = (
    <>
      <Pick label="Place" value={where} onChange={setWhere} options={placeOptions(places)} />
      <Pick label="Length" value={String(dur)} onChange={(v) => setDur(Number(v))} options={durOptions([...STACK_DURATIONS])} />
    </>
  );
  const subtitle = `Energy plus ancillary services at ${locName(where)}, ${durLabel(dur)}, $/kW-yr. Bars are realistic revenue by product; the diamond is the perfect-foresight total.`;
  if (loading) return waiting();
  if (!years.length) return <ChartMissing title="Revenue stack by year" subtitle={subtitle} controls={controls} what={`No revenue stack for ${where} at ${durLabel(dur)}. Missing results are never shown as zero.`} />;
  return (
    <Stack gap="xs">
      <FixtureBanner files={files} />
      <ChartCard
        title="Revenue stack by year"
        subtitle={subtitle}
        note={
          <>
            Backtest, not a forecast. The tint marks years that start after RTC+B went live on {fmtDate(RTCB_GO_LIVE)}. A year to date covers only the months shown.
            {years.some((y) => isUpperBoundYear(y.year)) && ` ${AS_UPPER_BOUND_NOTE}`}
          </>
        }
        option={(t) => buildStackOption(t, years)}
        csv={() => {
          const c = stackCsv(years);
          return c.rows.map((r) => Object.fromEntries(c.headers.map((h, i) => [h, r[i]])));
        }}
        height={360}
        controls={controls}
      />
    </Stack>
  );
}

// ------------------------------------------------------------ 5. top ten days

function TopTenCard({ index, durations, degs, baseDur, baseDeg }: Common & { degs: number[] }) {
  const [dur, setDur] = useChoice(baseDur);
  const [deg, setDeg] = useChoice(baseDeg);
  const data = useMemo(() => topTenShareByYear(index, { durationH: dur, deg }), [index, dur, deg]);
  return (
    <ChartCard
      title="Share of the year earned in the ten best days"
      subtitle={`How much of each year's revenue a ${durLabel(dur)} battery earned in its 10 best days, with ${degLabel(deg)} wear.`}
      note={`A high share means the year was decided by a few price spikes.${data.partial.length ? ` ${data.partial.join(', ')} is year to date.` : ''}`}
      option={(t) => yearBarsOption(t, data, { unit: 'share of the year', format: (v) => pct(v, 0) })}
      csv={() => yearCsv(data, 'top10_day_share')}
      controls={
        <>
          <Pick label="Length" value={String(dur)} onChange={(v) => setDur(Number(v))} options={durOptions(durations)} />
          <Pick label="Wear cost" value={String(deg)} onChange={(v) => setDeg(Number(v))} options={degOptions(degs)} />
        </>
      }
    />
  );
}
