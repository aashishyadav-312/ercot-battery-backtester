// Studio > Day (#/battery/day): replay one day of the scenario. A year strip to pick the day, then the day's prices, what the
// battery does and its state of charge on one time axis, with a cursor that plays across the day or follows a scrubber.
import { useEffect, useMemo, useState } from 'react';
import { Alert, Anchor, Button, SegmentedControl, Skeleton, Stack, Text, TextInput } from '@mantine/core';
import { useReducedMotion } from '@mantine/hooks';
import { toParams } from '../../custom/params';
import { fmtDate, num, usd } from '../../data/format';
import { PageHeader } from '../../pages/RunHeader';
import { ChartCard } from '../ui/ChartCard';
import { ScenarioBar } from '../scenario/ScenarioBar';
import { alignActual, dayCompare, dayTotal, noActualReason, stripDates } from '../../v8/fleet/assetModel';
import { ScenarioLink } from '../scenario/ScenarioLink';
import { hashQuery, scenarioQuery } from '../scenario/scenario';
import { useScenario } from '../scenario/useScenario';
import { isBaseWhatIf, runDay, useRun, type DayDetail } from '../solve';
import { DAY_CHART_HEIGHT, dayChartOption } from './dayChart';
import { bestDays, dateRange, dayRevenue, dayRows, dayView, daySummary, isDate, neighborDay, readoutAt, type DayMode } from './dayModel';
import { usePlayback } from './usePlayback';
import { AssetBar } from './AssetBar';
import { assetParam, useAssetReplay } from './useAssetReplay';
import { YearStrip, type StripDay } from './YearStrip';
import classes from './Day.module.css';

const isAbort = (e: unknown) => (e as { name?: string } | null)?.name === 'AbortError';

type Loaded = { key: string; detail?: DayDetail; error?: string };

/** `#/battery/day?<scenario>&date=...` for a day, from the address now. */
function dayHash(date: string): string {
  const q = new URLSearchParams(scenarioQuery(hashQuery(window.location.hash)));
  q.set('date', date);
  const asset = assetParam(hashQuery(window.location.hash));
  if (asset) q.set('asset', asset);
  return `#/battery/day?${q}`;
}

export default function DayPage() {
  const { form, whatIf, query, set } = useScenario();
  const params = useMemo(() => toParams(form), [form]);
  const reduceMotion = useReducedMotion();
  const requested = new URLSearchParams(query).get('date');
  const wanted = isDate(requested) ? requested : null;
  // V8: with `asset=<ID>` the page replays one real battery (its actual output over the optimal day), so it skips the year run.
  const assetId = assetParam(query);
  const replay = useAssetReplay(assetId, wanted);
  const assetOn = replay.status === 'ready' && !!replay.asset;
  const run = useRun(assetId && replay.status !== 'error' ? null : params, whatIf);
  const days = useMemo(() => run.result?.days ?? [], [run.result]);
  const strategy: DayMode = form.strategy;

  const best = useMemo(() => bestDays(days, strategy), [days, strategy]);
  // A page opened without a date shows the best day once the year run has finished, and writes it into the address.
  // For a battery it is the best of its recent days with actual output (the latest day when none has an estimate yet).
  const firstDay = assetOn ? replay.best[0]?.date ?? replay.dates.at(-1) ?? null : run.status === 'done' ? best[0]?.date ?? null : null;
  const date = wanted ?? firstDay;
  useEffect(() => {
    if (!wanted && firstDay) window.location.replace(dayHash(firstDay));
  }, [wanted, firstDay]);

  // The day itself, solved on its own so it opens before the year run is done.
  const paramsKey = JSON.stringify([params, whatIf.spreadScale, whatIf.dropTopDays]);
  const key = `${paramsKey}|${date}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    if (!date) return;
    const ctl = new AbortController();
    runDay(params, date, whatIf, { signal: ctl.signal })
      .then((detail) => { if (!ctl.signal.aborted) setLoaded({ key, detail }); })
      .catch((e) => { if (!ctl.signal.aborted && !isAbort(e)) setLoaded({ key, error: e instanceof Error ? e.message : String(e) }); });
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const current = loaded?.key === key ? loaded : null;
  const detail = current?.detail;
  const view = useMemo(() => (detail ? dayView(detail, strategy) : null), [detail, strategy]);
  const planMissing = !!detail && strategy === 'da' && !detail.plan;

  const play = usePlayback(view?.t.length ?? 0);
  const { reset } = play;
  useEffect(() => { reset(); }, [date, reset]);

  const solvedDates = useMemo(() => (assetOn ? replay.dates : run.status === 'done' ? days.map((d) => d.date) : null), [assetOn, replay.dates, run.status, days]);
  const open = (d: string) => { window.location.hash = dayHash(d); };
  const prev = date ? neighborDay(date, -1, solvedDates, form.startDate, form.endDate) : null;
  const next = date ? neighborDay(date, 1, solvedDates, form.startDate, form.endDate) : null;
  const [minDate, maxDate] = assetOn && replay.range ? [replay.range.first, replay.range.last]
    : solvedDates?.length ? [[...solvedDates].sort()[0], [...solvedDates].sort().at(-1)!] : [form.startDate, form.endDate];

  const stripDays: StripDay[] = useMemo(() => {
    if (assetOn && replay.asset && replay.range) {
      const a = replay.asset;
      return stripDates(replay.range.first, replay.range.last).map((d) => ({ date: d, revenue: replay.dates.includes(d) ? dayTotal(a.daily[d]) : null }));
    }
    const byDate = new Map(days.map((d) => [d.date, dayRevenue(d, strategy)]));
    return dateRange(form.startDate, form.endDate).map((d) => ({ date: d, revenue: byDate.get(d) ?? null }));
  }, [assetOn, replay.asset, replay.range, replay.dates, days, strategy, form.startDate, form.endDate]);

  const energy = form.powerMw * form.durationH;
  const read = view ? readoutAt(view, play.index) : null;
  const strategyLabel = strategy === 'da' ? 'day-ahead plan' : 'perfect foresight';
  // The battery's actual day on the replay's own intervals, and why it is missing when it is.
  const actual = useMemo(() => (assetOn && view && replay.output ? alignActual(replay.output, view.t) : null), [assetOn, view, replay.output]);
  const noActual = assetOn && date && view ? noActualReason(date, replay.index, replay.outputState, actual) : null;
  const compare = assetOn && date && view && replay.asset ? dayCompare(replay.asset.daily[date], view.total) : null;
  const option = useMemo(
    () => (view ? (t: Parameters<typeof dayChartOption>[0]) => dayChartOption(t, view, form.powerMw, energy, play.index, actual && actual.covered > 0 ? actual : null) : null),
    [view, form.powerMw, energy, play.index, actual],
  );

  return (
    <div className={classes.page}>
      <PageHeader title="Day replay" />
      {assetOn && replay.asset ? <AssetBar asset={replay.asset} node={form.location} /> : <ScenarioBar />}
      {replay.status === 'error' && <Alert color="yellow" title="Battery not found">There is no page data for {assetId}, so this is a plain replay of {form.location}. <a href="#/fleet">Back to the Fleet</a></Alert>}

      <div className={classes.dateRow}>
        <Button variant="default" disabled={!prev} onClick={() => prev && open(prev)} aria-label="Previous day">‹ Previous day</Button>
        <TextInput
          className={classes.dateField} type="date" label="Date" value={date ?? ''} min={minDate} max={maxDate}
          onChange={(e) => { const v = e.currentTarget.value; if (isDate(v) && v >= minDate && v <= maxDate) open(v); }}
        />
        <Button variant="default" disabled={!next} onClick={() => next && open(next)} aria-label="Next day">Next day ›</Button>
        <span className={classes.spacer} />
        <SegmentedControl
          aria-label="Schedule shown" value={strategy} onChange={(v) => set({ strategy: v === 'da' ? 'da' : 'pf' })}
          data={[{ value: 'pf', label: 'Perfect foresight' }, { value: 'da', label: 'Day-ahead plan' }]}
        />
      </div>

      {run.status === 'error' && <Alert color="red" title="Could not run the year">{run.error}</Alert>}
      <YearStrip
        days={stripDays} selected={date} onOpen={open} best={assetOn ? replay.best : best} hrefFor={dayHash} powerMw={form.powerMw} strategyLabel={strategyLabel}
        {...(assetOn ? { title: 'Recent days, as estimated', subtitle: 'One cell per day with actual output on the site, darker for a higher estimated revenue (energy plus ancillary services). Hatched days are not posted by ERCOT.' } : {})}
      />
      {!assetId && run.status !== 'done' && run.status !== 'error' && (
        <Text className={classes.note} role="status">Solving the year{run.progress > 0 ? `: ${Math.round(run.progress * 100)}%` : '…'} The strip fills in as months finish.</Text>
      )}

      {current?.error && (
        <Alert color="yellow" title={`No replay for ${date ? fmtDate(date) : 'this day'}`}>
          {current.error}. {!assetOn && best[0] && <a href={dayHash(best[0].date)}>Open the best day instead.</a>}
          {assetOn && replay.asset && <> The battery&apos;s monthly and daily estimates are on <a href={`#/fleet/asset?id=${encodeURIComponent(replay.asset.id)}`}>its page</a>.</>}
        </Alert>
      )}
      {!view && !current?.error && (
        <Stack gap="sm" aria-busy="true" aria-label="Loading the day">
          <Skeleton height={20} width="60%" />
          <Skeleton height={DAY_CHART_HEIGHT} radius="lg" />
        </Stack>
      )}

      {view && detail && read && option && (
        <>
          <p className={classes.lede} data-testid="day-summary">{daySummary(view, form.powerMw)}</p>
          {assetOn && noActual && <Alert color="yellow" data-testid="no-actual">{noActual}</Alert>}
          {actual && actual.covered > 0 && actual.covered < view.t.length && <p className={classes.note}>ERCOT has actual output for {num(actual.covered)} of {num(view.t.length)} intervals of this day; the dashed line breaks where it has none.</p>}
          {planMissing && <Alert color="yellow">The day-ahead plan skipped this day (day-ahead prices were missing), so the perfect-foresight schedule is shown.</Alert>}
          {!isBaseWhatIf(whatIf) && <p className={classes.note}>What-if on past prices, not a forecast.</p>}

          <div className={classes.replay}>
            <div>
              <ChartCard
                title={`${fmtDate(detail.date)} at ${form.location}`}
                subtitle={`Prices, what the battery does and its charge, in US Central time (${view.mode === 'da' ? 'day-ahead plan' : 'perfect foresight'}${actual && actual.covered > 0 ? '; dashed is what it actually did' : ''}).`}
                note="Prices are the real ones from this day. The day-ahead plan is made from day-ahead prices and settled at real-time prices."
                option={option}
                csv={() => dayRows(view).map((r, i) => (actual ? { ...r, actual_net_mw: actual.netMw[i], actual_state_of_charge_mwh: actual.socMwh[i] } : r))}
                height={DAY_CHART_HEIGHT}
              />
              <div className={classes.transport}>
                {!reduceMotion && (
                  <Button variant="default" onClick={play.playing ? play.pause : play.play} aria-pressed={play.playing}>
                    {play.playing ? 'Pause' : 'Play'}
                  </Button>
                )}
                <input
                  className={classes.scrubber} type="range" min={0} max={view.t.length - 1} step={1} value={play.index}
                  aria-label="Time of day" aria-valuetext={read.time}
                  onChange={(e) => { play.pause(); play.seek(Number(e.currentTarget.value)); }}
                />
              </div>
            </div>
            <div className={classes.readout} data-testid="day-readout">
              <p className={classes.readTime}>At {read.time}</p>
              <div className={classes.stat}>
                <span className={classes.statLabel}>Revenue so far</span>
                <span className={classes.statValue}>{usd(read.revenueSoFar, 0)}</span>
                <span className={classes.statHint}>of {usd(view.total, 0)} today</span>
              </div>
              <div className={classes.stat}>
                <span className={classes.statLabel}>State of charge</span>
                <span className={classes.statValue}>{num(read.socMwh, 1)} MWh</span>
                <span className={classes.statHint}>{energy > 0 ? num((read.socMwh / energy) * 100, 0) : '0'}% of {num(energy, 0)} MWh</span>
              </div>
              <div className={classes.stat}>
                <span className={classes.statLabel}>Price now</span>
                <span className={classes.statValue}>{usd(read.price, 2)}</span>
                <span className={classes.statHint}>$/MWh, real-time{read.chargeMw > 0 ? ` · charging ${num(read.chargeMw, 0)} MW` : read.dischargeMw > 0 ? ` · discharging ${num(read.dischargeMw, 0)} MW` : ' · idle'}</span>
              </div>
              {actual && actual.covered > 0 && (
                <div className={classes.stat} data-testid="actual-readout">
                  <span className={classes.statLabel}>What it did</span>
                  <span className={classes.statValue}>{actual.netMw[read.index] == null ? 'no data' : `${num(actual.netMw[read.index], 0)} MW`}</span>
                  <span className={classes.statHint}>{actual.socMwh[read.index] == null ? 'actual, from the disclosure' : `actual, ${num(actual.socMwh[read.index], 1)} MWh stored`}</span>
                </div>
              )}
            </div>
          </div>

          <section aria-label="Perfect foresight against the day-ahead plan">
            <Text component="h2" fw={620} size="md" c="bright" m={0} mb="xs">{compare ? 'What it earned against the best it could' : 'Perfect foresight against the plan'}</Text>
            <table className={classes.compare}>
              <thead>
                <tr><th scope="col">This day</th><th scope="col">Revenue</th><th scope="col">Per kW</th></tr>
              </thead>
              <tbody>
                <tr><th scope="row">Perfect foresight</th><td>{usd(detail.totals.pf, 0)}</td><td>{usd(detail.totals.pf / (form.powerMw * 1000), 2)}</td></tr>
                <tr>
                  <th scope="row">Day-ahead plan</th>
                  <td>{detail.totals.plan == null ? 'skipped' : usd(detail.totals.plan, 0)}</td>
                  <td>{detail.totals.plan == null ? '–' : usd(detail.totals.plan / (form.powerMw * 1000), 2)}</td>
                </tr>
                {compare && (
                  <tr data-testid="actual-row">
                    <th scope="row">Actual (estimate)</th>
                    <td>{compare.actual === null ? 'no estimate' : usd(compare.actual, 0)}</td>
                    <td>{compare.actual === null ? '–' : usd(compare.actual / (form.powerMw * 1000), 2)}</td>
                  </tr>
                )}
                <tr>
                  <th scope="row">Plan minus perfect</th>
                  <td>{detail.totals.plan == null ? '–' : usd(detail.totals.plan - detail.totals.pf, 0)}</td>
                  <td>{detail.totals.plan == null ? '–' : usd((detail.totals.plan - detail.totals.pf) / (form.powerMw * 1000), 2)}</td>
                </tr>
              </tbody>
            </table>
            <p className={classes.note} style={{ marginTop: 8 }}>
              Perfect foresight knows every real-time price in advance. The plan commits hourly from day-ahead prices and is paid real-time prices.
              {' '}Cycles that day: {num(detail.totals.cycles, 2)}.
            </p>
            {compare && (
              <p className={classes.note} style={{ marginTop: 8 }} data-testid="actual-note">
                {compare.share !== null ? `The battery's estimated energy revenue was ${num(compare.share * 100, 0)}% of the perfect-foresight total. ` : ''}
                Actual (estimate) is energy only, from day-ahead and real-time settlement points{compare.actualAs !== null ? `; ancillary services added an estimated ${usd(compare.actualAs, 0)} more` : ''}.
                {compare.mwhOut !== null ? ` It discharged ${num(compare.mwhOut, 1)} MWh${compare.mwhIn !== null ? ` and charged ${num(compare.mwhIn, 1)} MWh` : ''}.` : ''}
                {' '}Not included: tolls, hedges, uplift, fees and ancillary deployment energy. See <a href="#/learn/method">Method</a>.
              </p>
            )}
          </section>
        </>
      )}

      <nav className={classes.links} aria-label="Related pages">
        <Anchor component={ScenarioLink} page="studio">Open the year in Battery</Anchor>
        <Anchor component={ScenarioLink} page="prices">Prices for this location</Anchor>
      </nav>
    </div>
  );
}
