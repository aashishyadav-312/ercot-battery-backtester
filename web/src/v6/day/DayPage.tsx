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
import { ScenarioLink } from '../scenario/ScenarioLink';
import { hashQuery, scenarioQuery } from '../scenario/scenario';
import { useScenario } from '../scenario/useScenario';
import { isBaseWhatIf, runDay, useRun, type DayDetail } from '../solve';
import { DAY_CHART_HEIGHT, dayChartOption } from './dayChart';
import { bestDays, dateRange, dayRevenue, dayRows, dayView, daySummary, isDate, neighborDay, readoutAt, type DayMode } from './dayModel';
import { usePlayback } from './usePlayback';
import { YearStrip, type StripDay } from './YearStrip';
import classes from './Day.module.css';

const isAbort = (e: unknown) => (e as { name?: string } | null)?.name === 'AbortError';

type Loaded = { key: string; detail?: DayDetail; error?: string };

/** `#/battery/day?<scenario>&date=...` for a day, from the address now. */
function dayHash(date: string): string {
  const q = new URLSearchParams(scenarioQuery(hashQuery(window.location.hash)));
  q.set('date', date);
  return `#/battery/day?${q}`;
}

export default function DayPage() {
  const { form, whatIf, query, set } = useScenario();
  const params = useMemo(() => toParams(form), [form]);
  const reduceMotion = useReducedMotion();
  const run = useRun(params, whatIf);
  const days = useMemo(() => run.result?.days ?? [], [run.result]);
  const strategy: DayMode = form.strategy;

  const requested = new URLSearchParams(query).get('date');
  const wanted = isDate(requested) ? requested : null;
  const best = useMemo(() => bestDays(days, strategy), [days, strategy]);
  // A page opened without a date shows the best day once the year run has finished, and writes it into the address.
  const date = wanted ?? (run.status === 'done' ? best[0]?.date ?? null : null);
  useEffect(() => {
    if (!wanted && run.status === 'done' && best[0]) window.location.replace(dayHash(best[0].date));
  }, [wanted, run.status, best]);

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

  const solvedDates = useMemo(() => (run.status === 'done' ? days.map((d) => d.date) : null), [run.status, days]);
  const open = (d: string) => { window.location.hash = dayHash(d); };
  const prev = date ? neighborDay(date, -1, solvedDates, form.startDate, form.endDate) : null;
  const next = date ? neighborDay(date, 1, solvedDates, form.startDate, form.endDate) : null;
  const [minDate, maxDate] = solvedDates?.length ? [[...solvedDates].sort()[0], [...solvedDates].sort().at(-1)!] : [form.startDate, form.endDate];

  const stripDays: StripDay[] = useMemo(() => {
    const byDate = new Map(days.map((d) => [d.date, dayRevenue(d, strategy)]));
    return dateRange(form.startDate, form.endDate).map((d) => ({ date: d, revenue: byDate.get(d) ?? null }));
  }, [days, strategy, form.startDate, form.endDate]);

  const energy = form.powerMw * form.durationH;
  const read = view ? readoutAt(view, play.index) : null;
  const strategyLabel = strategy === 'da' ? 'day-ahead plan' : 'perfect foresight';
  const option = useMemo(
    () => (view ? (t: Parameters<typeof dayChartOption>[0]) => dayChartOption(t, view, form.powerMw, energy, play.index) : null),
    [view, form.powerMw, energy, play.index],
  );

  return (
    <div className={classes.page}>
      <PageHeader title="Day replay" />
      <ScenarioBar />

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
        days={stripDays} selected={date} onOpen={open} best={best} hrefFor={dayHash} powerMw={form.powerMw} strategyLabel={strategyLabel}
      />
      {run.status !== 'done' && run.status !== 'error' && (
        <Text className={classes.note} role="status">Solving the year{run.progress > 0 ? `: ${Math.round(run.progress * 100)}%` : '…'} The strip fills in as months finish.</Text>
      )}

      {current?.error && (
        <Alert color="yellow" title={`No replay for ${date ? fmtDate(date) : 'this day'}`}>
          {current.error}. {best[0] && <a href={dayHash(best[0].date)}>Open the best day instead.</a>}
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
          {planMissing && <Alert color="yellow">The day-ahead plan skipped this day (day-ahead prices were missing), so the perfect-foresight schedule is shown.</Alert>}
          {!isBaseWhatIf(whatIf) && <p className={classes.note}>What-if on past prices, not a forecast.</p>}

          <div className={classes.replay}>
            <div>
              <ChartCard
                title={`${fmtDate(detail.date)} at ${form.location}`}
                subtitle={`Prices, what the battery does and its charge, in US Central time (${view.mode === 'da' ? 'day-ahead plan' : 'perfect foresight'}).`}
                note="Prices are the real ones from this day. The day-ahead plan is made from day-ahead prices and settled at real-time prices."
                option={option}
                csv={() => dayRows(view)}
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
            </div>
          </div>

          <section aria-label="Perfect foresight against the day-ahead plan">
            <Text component="h2" fw={620} size="md" c="bright" m={0} mb="xs">Perfect foresight against the plan</Text>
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
