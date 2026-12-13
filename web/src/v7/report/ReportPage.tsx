// The node report (v7 Step 5), `#/nodes/report?loc=CODE&rd=2`. One page that answers: is this node worth a battery, will its edge last,
// and how bad can it get? Data: reports/nodes/<CODE>.json, assets/batteries.json and meta.json from the shared data (data-live).
// Every number comes from those files; nothing is typed here (shell/numbers.test.ts).
import { useEffect, useMemo, useState } from 'react';
import { Button, Title } from '@mantine/core';
import { Card } from '../../components/Card';
import { IconDownload } from '../../components/Icons';
import { MONTHS, downloadCsv, fmtDate, num, usd } from '../../data/format';
import { nearestNodes } from '../../v4/geo/nearest';
import { nearestPlace } from '../../v4/geo/place';
import { bookCallHref } from '../../v6/config/contact';
import { countBookCall } from '../../v6/contact/BookCall';
import { buildHash } from '../../shell/route';
import { LocationPicker } from '../../v6/scenario/LocationPicker';
import { ChartCard } from '../../v6/ui/ChartCard';
import { rowsToTable } from '../../v6/ui/chartCsv';
import { latestYear } from '../config/latestYear';
import { DEFAULT_RADIUS_MILES, KM_PER_MILE } from '../assets/config';
import { nearby, nearbyUnits, useBatteries, type BatteryUnit } from '../assets/nearby';
import { RangeCard } from '../range/RangeCard';
import { BatteryTable, SOURCE_SHORT } from './BatteryTable';
import { useFleetLinks } from '../../v8/links/fleetLinks';
import { WatchButton } from '../../v9/watch/WatchButton';
import { dealHash } from '../../v11/deal/address';
import { SubscribeBox } from '../../v9/brief/SubscribeBox';
import { WhatDrives } from '../../v12/constraints/WhatDrives';
import { NearbyMap } from './NearbyMap';
import { premiumOption, rankOption } from './charts';
import { DURATIONS, EVENTS, METHOD_HASH, NODE_PRICES_FROM_NOTE, PRINT_NOTE, PRINT_SETTLE_MS, RESAMPLES, RTCB, HISTORY_START, type Dur } from './config';
import { CSV_COLUMNS, reportCsvRows } from './csv';
import { useGeo, useReport, useReportIndex, useReportParams } from './hooks';
import { allPctYears, isNode, monthLabel, pctYears, premiumStats, signedUsd, yearTag, type ReportFile } from './model';
import { reportHash, type ReportParams } from './params';
import { buildVerdict } from './verdict';
import classes from './Report.module.css';

/** Counts a click or a view in GoatCounter (a no-op where it is not loaded). */
function count(path: string): void {
  try { (window as unknown as { goatcounter?: { count: (o: object) => void } }).goatcounter?.count({ path, title: path, event: true }); } catch { /* blocked */ }
}

const KIND_LABEL: Record<string, string> = { node: 'Resource node', hub: 'Trading hub', zone: 'Load zone' };
const go = (hash: string) => { window.location.hash = hash; };

export default function ReportPage() {
  const params = useReportParams();
  const state = useReport(params.loc);

  // The print sheet hides the shell only while this page is open.
  useEffect(() => {
    document.documentElement.setAttribute('data-report-print', '');
    return () => document.documentElement.removeAttribute('data-report-print');
  }, []);

  const code = params.loc;
  useEffect(() => { if (code) document.title = `${code} report · Chargeline`; }, [code]);
  const ready = state.status === 'ready' ? state.report : null;
  useEffect(() => { if (ready) count(EVENTS.view); }, [ready]);

  return (
    <div className={classes.page} data-testid="report-page">
      {!code && <Choose />}
      {code && state.status === 'loading' && <p className={classes.status} aria-busy="true" data-testid="report-loading">Loading the report for {code}…</p>}
      {code && state.status === 'missing' && <Missing code={code} dur={params.rd} reason={state.reason} />}
      {ready && <Report report={ready} dur={params.rd} near={params.near} />}
    </div>
  );
}

// ------------------------------------------------------------------ no node chosen

function Choose() {
  return (
    <div className={classes.empty} data-testid="report-choose">
      <Title order={1} fz={{ base: 28, md: 36 }}>Node report</Title>
      <p>Pick a node, hub or load zone to see its report: how it ranks, whether its edge over its hub lasts, and the range of revenue a battery could have earned.</p>
      <LocationPicker value="" placeholder="Type a node, hub or county" label="Node" w={320} onChange={(c) => go(reportHash({ loc: c }))} />
    </div>
  );
}

// ------------------------------------------------------------------ no report for this code

function Missing({ code, dur, reason }: { code: string; dur: Dur; reason: string }) {
  const index = useReportIndex(true);
  const geo = useGeo(true);
  const near = useMemo(() => {
    const here = geo.nodeIndex?.[code];
    if (!here || !index || !geo.nodeIndex) return null;
    const have = Object.fromEntries(Object.entries(geo.nodeIndex).filter(([c]) => c !== code && index.includes(c)));
    const hit = nearestNodes(have, here.lat, here.lon, 1);
    return hit.nodes[0] ?? null;
  }, [code, index, geo.nodeIndex]);
  const battery = buildHash('studio', { location: code, duration: dur, year: latestYear(), deg: 10 });
  return (
    <div className={classes.empty} data-testid="report-missing">
      <Title order={1} fz={{ base: 28, md: 36 }}>No report for {code} yet</Title>
      <p>Reports are built once a month for the nodes that have prices. This one has none, so there is nothing to rank or resample.</p>
      {near && (
        <p data-testid="report-nearest">
          The nearest node with a report is <a href={reportHash({ loc: near.code, rd: dur })}>{near.code}</a>, {num(near.km / KM_PER_MILE)} miles away{near.county ? ` in ${near.county} County` : ''}.
        </p>
      )}
      <p><a href={battery}>Run a battery at {code}</a> on past prices, or <a href="#/nodes">open the Nodes map</a>.</p>
      <p className={classes.footnote} data-reason={reason}>The file reports/nodes/{code}.json is not on the site.</p>
    </div>
  );
}

// ------------------------------------------------------------------ the report

function Report({ report, dur, near: place }: { report: ReportFile; dur: Dur; near: ReportParams['near'] }) {
  const d = String(dur);
  const node = isNode(report);
  const hasSite = node && report.lat !== null && report.lon !== null;
  const geo = useGeo(true);
  const bat = useBatteries(hasSite);
  const { links: fleet } = useFleetLinks(hasSite);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(''), 4000);
    return () => clearTimeout(t);
  }, [note]);

  // Batteries inside the ring.
  const units = useMemo(() => (hasSite && bat.data ? nearbyUnits(bat.data.units, report.lat!, report.lon!, DEFAULT_RADIUS_MILES) : null), [hasSite, bat.data, report.lat, report.lon]);
  const totals = useMemo(() => (hasSite && bat.data ? nearby(bat.data.units as BatteryUnit[], report.lat!, report.lon!, DEFAULT_RADIUS_MILES) : null), [hasSite, bat.data, report.lat, report.lon]);
  const verdict = useMemo(() => buildVerdict(report, dur, totals, DEFAULT_RADIUS_MILES), [report, dur, totals]);

  const range = report.range[d] ?? null;
  const rows = report.premium[d];
  const prem = premiumStats(rows);
  const years = pctYears(report, dur);
  const pctYear = years.at(-1);
  const pctNow = pctYear !== undefined ? report.pct[d]![String(pctYear)] : null;
  const yearForLinks = Math.max(...allPctYears(report), ...Object.keys(report.years).map(Number), 0) || latestYear();
  const tag = (y: number) => yearTag(y, report.through);
  const sourceNames = useMemo(() => Object.fromEntries((bat.data?.sources ?? []).map((s) => [s.id, SOURCE_SHORT[s.id] ?? s.name])), [bat.data]);

  const city = useMemo(() => {
    if (!hasSite || !geo.places) return null;
    const hit = nearestPlace(geo.places, report.lat!, report.lon!);
    return hit ? { name: hit.place.name, miles: hit.km / KM_PER_MILE } : null;
  }, [hasSite, geo.places, report.lat, report.lon]);

  const meta = [
    KIND_LABEL[report.kind] ?? report.kind,
    report.lz && report.kind === 'node' ? `Load zone ${report.lz}` : null,
    report.hub && report.hub !== report.code ? `Hub ${report.hub}` : null,
    report.county ? `${report.county} County` : null,
    city ? `${num(Math.max(1, Math.round(city.miles)))} ${Math.round(city.miles) === 1 ? 'mile' : 'miles'} from ${city.name}` : null,
  ].filter(Boolean).join(' · ');

  const copyLink = () => {
    const url = window.location.href;
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(() => setNote('Link copied.'), () => setNote('Could not copy. The address bar has the link.'));
    else setNote('Could not copy. The address bar has the link.');
  };
  const csvRows = () => reportCsvRows({ report, dur, units, miles: DEFAULT_RADIUS_MILES, sourceNames });
  const download = () => {
    count(EVENTS.csv);
    const t = rowsToTable(csvRows());
    downloadCsv(`chargeline-report-${report.code}-${dur}h.csv`, t.headers.length ? t.headers : [...CSV_COLUMNS], t.rows);
  };
  const print = () => {
    count(EVENTS.print);
    // Hold the page at sheet width until the charts have redrawn, then open the print dialog.
    const root = document.documentElement;
    root.setAttribute('data-report-printing', '');
    const done = () => { root.removeAttribute('data-report-printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => { window.print(); }, PRINT_SETTLE_MS);
  };

  const scenario = { location: report.code, duration: dur, year: yearForLinks, deg: 10 };
  const hubName = report.hub && report.hub !== report.code ? report.hub : 'the hub';
  const shareHash = reportHash({ loc: report.code, rd: dur, near: place });

  return (
    <>
      {/* ------------------------------------------------ head */}
      <section className={classes.head} aria-label="Node" data-testid="report-head">
        <div className={classes.headTop}>
          <p className={classes.eyebrow}>Nodes · Report · {dur}-hour battery{pctYear !== undefined ? ` · ${tag(pctYear)}` : ''}</p>
        </div>
        {place && <p className={classes.nearNote} data-testid="report-near">Nearest node to {place.place}, {Number(place.miles.toFixed(1)).toLocaleString('en-US')} {place.miles === 1 ? 'mile' : 'miles'} away.</p>}
        <Title order={1} className={classes.title} data-testid="report-title">{report.code}</Title>
        <p className={classes.meta} data-testid="report-meta">{meta}</p>
        <div className={`${classes.picker} ${classes.noPrint}`}>
          <LocationPicker value={report.code} label="Switch node" size="sm" onChange={(c) => go(reportHash({ loc: c, rd: dur }))} />
        </div>
        <div className={`${classes.actions} ${classes.noPrint}`}>
          <WatchButton kind="node" id={report.code} />
          <Button variant="default" size="md" radius="xl" onClick={copyLink}>Copy link</Button>
          <Button variant="default" size="md" radius="xl" leftSection={<IconDownload />} onClick={download} data-testid="report-csv">Download CSV</Button>
          <Button variant="default" size="md" radius="xl" onClick={print} data-testid="report-print">Print</Button>
          <Button component="a" variant="default" size="md" radius="xl" href={buildHash('studio', scenario)} data-testid="report-run">Run in Battery</Button>
          <Button component="a" variant="default" size="md" radius="xl" href={buildHash('day', scenario)} data-testid="report-day">Replay its best day</Button>
          <Button component="a" variant="default" size="md" radius="xl" href={dealHash(report.code, dur)} data-testid="report-deal">Check a deal</Button>
          <Button component="a" variant="default" size="md" radius="xl" href={`#/battery/large-load?loc=${encodeURIComponent(report.code)}`} data-testid="report-largeload">Size a large load</Button>
          <Button component="a" size="md" radius="xl" href={bookCallHref()} target="_blank" rel="noopener" onClick={() => { countBookCall(); count(EVENTS.call); }} data-testid="report-call">Book a call</Button>
        </div>
        <p className={classes.status} role="status" aria-live="polite">{note}</p>
      </section>

      {/* ------------------------------------------------ verdict and tiles */}
      <section className={classes.card} aria-label="Verdict" data-testid="report-verdict">
        <div className={classes.verdictTop}>
          <div className={classes.verdictText}>
            <span className={classes.lab}>Verdict</span>
            {verdict ? (
              <>
                <p className={classes.headline} data-testid="verdict-headline">{verdict.headline}</p>
                {verdict.nearby && <p className={classes.second} data-testid="verdict-nearby">{verdict.nearby}</p>}
              </>
            ) : (
              <p className={classes.headline} data-testid="verdict-headline">
                {node ? `No rank for ${dur}-hour batteries on file for ${report.code}.` : `${report.code} is a price average, so it is not ranked against resource nodes.`}
              </p>
            )}
          </div>
          <div role="group" aria-label="Battery length" className={`${classes.group} ${classes.noPrint}`}>
            {DURATIONS.map((x) => (
              <button key={x} type="button" className={classes.pill} aria-pressed={x === dur} onClick={() => go(reportHash({ loc: report.code, rd: x, near: place }))}>{x} h</button>
            ))}
          </div>
        </div>
        <div className={classes.tiles}>
          <Tile label="P50 · plan" value={range ? usd(range.plan[1], 1) : '–'} unit={range ? '$/kW-yr, the middle of the range' : 'Not enough history for a range'} accent />
          <Tile label="P90 (downside) · plan" value={range ? usd(range.plan[0], 1) : '–'} unit={range ? '$/kW-yr, 9 in 10 resampled years earned at least this' : 'Not enough history for a range'} />
          <Tile
            label="Premium over hub"
            value={node ? signedUsd(prem.recent) : '–'}
            unit={!node ? 'A hub has no premium over itself' : prem.recent === null ? 'No premium on file' : `$/kW-month over ${hubName}, last ${prem.recentMonths} months`}
          />
          <Tile
            label={`Rank${pctYear !== undefined ? ` · ${tag(pctYear)}` : ''}`}
            value={pctNow != null ? `Top ${Math.max(1, Math.ceil(100 - pctNow))}%` : '–'}
            unit={pctNow != null ? `${pctNow.toFixed(1)} percentile of ERCOT resource nodes` : 'Hubs and zones are not ranked'}
          />
        </div>
      </section>

      {/* ------------------------------------------------ range (Step 6) */}
      <RangeCard code={report.code} dur={dur} />

      {/* ------------------------------------------------ premium by month */}
      {node && rows && rows.length ? (
        <ChartCard
          title={`Premium over ${hubName} by month`}
          subtitle={`Monthly revenue at ${report.code} minus the hub’s, for a ${dur}-hour battery, in $/kW. Above zero means the node beat its hub.`}
          note={<>{historyNote(rows[0][0])}</>}
          height={300}
          option={premiumOption({ rows, hub: report.hub, earlier: rows[0][0] > HISTORY_START, earlierLabel: 'Hub and zone prices only' })}
          csv={() => rows.filter((r) => r[1] !== null).map(([month, v]) => ({ month, 'premium_usd_per_kw': v }))}
          label={`Premium over ${hubName} by month. ${prem.above} of ${prem.months} months above the hub.`}
        />
      ) : (
        <div className={classes.notice} data-testid="premium-none">
          {node ? `No premium series for ${report.code} yet.` : `${report.code} is the price a node’s premium is measured against, so it has no premium of its own.`}
        </div>
      )}
      {node && prem.months > 0 && (
        <p className={classes.count} data-testid="premium-count">
          <span className={classes.strong}>Above the hub in {prem.above} of {prem.months} months</span> on file, {monthLabel(prem.first!, MONTHS)} to {monthLabel(prem.last!, MONTHS)}. Orange bars are above {hubName}, grey below. The black line marks RTC+B, {fmtDate(RTCB.date)}.
        </p>
      )}

      {/* ------------------------------------------------ what drives the premium (v12 Step 4) */}
      <WhatDrives code={report.code} kind={report.kind} hub={report.hub} />

      {/* ------------------------------------------------ rank + method */}
      <div className={classes.twoCol}>
        {years.length ? (
          <ChartCard
            title="Rank by year"
            subtitle="Percentile among ERCOT resource nodes for each year, for 1, 2 and 4 hour batteries. The strong line is the length you picked."
            note="Higher is better. A percentile of 90 means 9 in 10 nodes earned the same or less. A part year compares every node over the same dates."
            height={260}
            option={rankOption({ report, dur })}
            csv={() => DURATIONS.flatMap((x) => Object.entries(report.pct[String(x)] ?? {}).map(([y, v]) => ({ duration_h: x, year: tag(Number(y)), percentile: v })))}
            label={`Percentile by year for ${report.code}`}
          />
        ) : node ? (
          <div className={classes.notice} data-testid="rank-none">No percentile on file yet.</div>
        ) : null}
        <section className={classes.card} aria-label="Method and sources" data-testid="report-method">
          <div className={classes.sectionHead}>
            <span className={classes.lab}>Method and sources</span>
            <h2 className={classes.h2}>How these numbers are made</h2>
          </div>
          <ul className={classes.methodList}>
            <li><b>Strategies.</b> Plan is the day-ahead plan settled at real-time prices. Perfect foresight knows every real-time price.</li>
            <li><b>Premium.</b> The node’s perfect-foresight revenue minus its hub’s, same month and battery length.</li>
            <li><b>Percentile.</b> The share of resource nodes that earned the same or less that year.</li>
            <li><b>Range.</b> {num(RESAMPLES)} years rebuilt by picking each calendar month from a random past year. P90 is the downside, P10 the upside.</li>
            <li><b>The slider.</b> Reruns past prices with daily spreads cut. A what-if, not a forecast.</li>
          </ul>
          <ul className={classes.sources} data-testid="report-sources">
            <li>ERCOT node prices through {fmtDate(report.through)}</li>
            {(bat.data?.sources ?? []).map((s) => (
              <li key={s.id}><a href={s.url} target="_blank" rel="noreferrer">{s.name}</a>{s.asOf ? `, as of ${fmtDate(s.asOf)}` : ''}{s.note ? `. ${s.note}` : ''}</li>
            ))}
          </ul>
          <a href={METHOD_HASH} className={classes.link}>Help › Method</a>
        </section>
      </div>

      {/* ------------------------------------------------ batteries nearby */}
      {hasSite ? (
        <Card
          title={`Batteries within ${DEFAULT_RADIUS_MILES} miles`}
          subtitle="Who else will chase these spreads: operating and planned units from EIA-860M, and projects in the ERCOT queue."
          csv={units ? () => { const t = rowsToTable(reportCsvRows({ report, dur, units, miles: DEFAULT_RADIUS_MILES, sourceNames }).filter((r) => String(r.section).startsWith('batteries'))); return { filename: `chargeline-batteries-${report.code}.csv`, headers: t.headers.length ? t.headers : [...CSV_COLUMNS], rows: t.rows }; } : undefined}
        >
          {() => (
            <div data-testid="report-batteries">
              {bat.loading && <p className={classes.status} aria-busy="true">Loading batteries…</p>}
              {!bat.loading && !units && <p className={classes.notice} data-testid="batteries-none">The batteries file is not available right now, so this section is empty. The rest of the report does not depend on it.</p>}
              {units && totals && (
                <>
                  <div className={classes.totals}>
                    <Total label="Operating" mw={totals.operating.mw} n={totals.operating.units} />
                    <Total label="Planned" mw={totals.planned.mw} n={totals.planned.units} signed={totals.planned.signed.mw} />
                    <Total label="In the queue" mw={totals.queue.mw} n={totals.queue.units} signed={totals.queue.signed.mw} accent />
                  </div>
                  <div className={classes.mapRow}>
                    <div className={classes.mapWrap}>
                      <NearbyMap code={report.code} lat={report.lat!} lon={report.lon!} miles={DEFAULT_RADIUS_MILES} units={units} outline={geo.outline} places={geo.places} />
                      <ul className={classes.legend} aria-label="Map key">
                        <li><span className={classes.swatch} data-status="operating" />Operating</li>
                        <li><span className={classes.swatch} data-status="planned" />Planned</li>
                        <li><span className={classes.swatch} data-status="queue" />Queue, approximate location</li>
                      </ul>
                    </div>
                    {units.length ? <BatteryTable units={units} fleet={fleet} /> : <p className={classes.notice} data-testid="batteries-empty">No operating, planned or queued batteries within {DEFAULT_RADIUS_MILES} miles of {report.code}.</p>}
                  </div>
                  <p className={classes.footnote}>IA signed: the project has a signed interconnection agreement, so it is far likelier to be built than the rest of the queue. The radius is a screening choice, not a market rule.</p>
                </>
              )}
            </div>
          )}
        </Card>
      ) : (
        <div className={classes.notice} data-testid="batteries-hub">{node ? `${report.code} has no placed location, so batteries nearby cannot be measured.` : `${report.code} is a price average with no site, so there are no batteries nearby to measure.`}</div>
      )}

      <SubscribeBox where="report" />

      <div className={classes.foot}>
        <span>{`Data through ${fmtDate(report.through)} · prices refresh monthly`}</span>
        <span data-testid="report-link">{shareHash}</span>
        <span className={classes.printOnly}>{PRINT_NOTE}</span>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ small parts

function Tile({ label, value, unit, accent }: { label: string; value: string; unit: string; accent?: boolean }) {
  return (
    <div className={classes.tile} data-testid="report-tile">
      <span className={classes.lab}>{label}</span>
      <span className={classes.tileValue} data-accent={accent || undefined}>{value}</span>
      <span className={classes.tileUnit}>{unit}</span>
    </div>
  );
}

function Total({ label, mw, n, signed, accent }: { label: string; mw: number; n: number; signed?: number; accent?: boolean }) {
  return (
    <div className={classes.total}>
      <span className={classes.totalValue} data-accent={accent || undefined}>{num(Math.round(mw))} MW</span>
      <span className={classes.lab}>{label}</span>
      <span className={classes.totalSub}>{n} {n === 1 ? 'project' : 'projects'}{signed ? `, ${num(Math.round(signed))} MW IA signed` : ''}</span>
    </div>
  );
}

/** The line under the premium chart about how far back the node's prices go. */
function historyNote(first: string): string {
  return first > HISTORY_START ? `Node prices start ${monthLabel(first, MONTHS)}. ${NODE_PRICES_FROM_NOTE}` : 'Node prices cover every month shown.';
}
