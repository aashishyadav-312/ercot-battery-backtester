// Battery > Large load (`#/battery/large-load`). For power procurement and site selection leads at data center developers, and the
// battery developers who pitch them: should this site add a battery, and how big? From the node's past prices it shows how many
// hours a flexible connection would have been curtailed and how long the longest event ran, the battery that covers them and what it
// costs, what it earns at each reserve floor, and a plain verdict between a battery, on-site generators and waiting for the grid.
// Every number comes from price files, the solver pool or config (shell/numbers.test.ts); the maths lives in ../sizing.
import { useEffect, useMemo, useState } from 'react';
import { Button, Skeleton } from '@mantine/core';
import { IconDownload } from '../../components/Icons';
import { downloadCsv, fmtDate, num } from '../../data/format';
import { bookCallHref } from '../../v6/config/contact';
import { countBookCall } from '../../v6/contact/BookCall';
import { rowsToTable } from '../../v6/ui/chartCsv';
import { reportHash } from '../../v7/report/params';
import { EVENTS, PRINT_ATTR, PRINT_SETTLE_MS } from './config';
import { CSV_COLUMNS, largeLoadCsvRows } from './csv';
import { Earnings } from './Earnings';
import { useCurtailment, useEarnings, useLargeLoadParams, usePlace } from './hooks';
import { Inputs } from './Inputs';
import { frameText, verdictInputs } from './model';
import { RulesBox } from './RulesBox';
import { Tiles } from './Tiles';
import { Verdict } from './Verdict';
import { YearStrip } from './YearStrip';
import classes from './LargeLoad.module.css';

/** Counts a click or a view in GoatCounter (a no-op where it is not loaded). */
function count(path: string): void {
  try { (window as unknown as { goatcounter?: { count: (o: object) => void } }).goatcounter?.count({ path, title: path, event: true }); } catch { /* blocked */ }
}

export default function LargeLoadPage() {
  const [p, set] = useLargeLoadParams();
  const place = usePlace(p);
  const curt = useCurtailment(place, p);
  const sized = curt.status === 'ready' ? curt.sized : null;
  const view = sized?.years.find((y) => y.year === place?.year);
  const earn = useEarnings(place, view, sized, p);
  const [note, setNote] = useState('');

  useEffect(() => { document.title = `Large load · ${p.loc} · Chargeline`; }, [p.loc]);
  useEffect(() => { count(EVENTS.view); }, []);
  useEffect(() => {
    document.documentElement.setAttribute(PRINT_ATTR, '');
    return () => document.documentElement.removeAttribute(PRINT_ATTR);
  }, []);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(''), 4000);
    return () => clearTimeout(t);
  }, [note]);

  const floors = useMemo(() => [...earn.floors.values()].sort((a, b) => a.rf - b.rf), [earn.floors]);
  const pickedFloor = earn.floors.get(p.rf);
  const vInputs = useMemo(
    () => (sized && pickedFloor ? verdictInputs({ p, size: sized.size, summary: sized.summary, earningsUsdYr: pickedFloor.energyUsd + pickedFloor.ancillaryUsd, fourCpUsdYr: pickedFloor.fourCpUsd }) : null),
    [sized, pickedFloor, p],
  );
  const nothingToCover = !!sized && sized.size.mw <= 0;

  const years = place?.nodeYears.filter((y) => place.seriesYears.includes(y)) ?? [];
  const range = place && place.seriesYears.length ? `${Math.min(...place.seriesYears)} to ${Math.max(...place.seriesYears)}` : '';
  const through = view ? `Prices on file ${range}${view.through ? `; ${view.year} runs through ${fmtDate(view.through)}` : ''}.` : '';
  const seriesNote = place && place.seriesCode !== p.loc ? ` Curtailment is read from ${place.seriesCode}, the node's load zone.` : '';

  const copyLink = () => {
    const url = window.location.href;
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(() => setNote('Link copied.'), () => setNote('Could not copy. The address bar has the link.'));
    else setNote('Could not copy. The address bar has the link.');
  };
  const download = () => {
    count(EVENTS.csv);
    const t = rowsToTable(largeLoadCsvRows({ p, seriesCode: place?.seriesCode ?? p.loc, year: place?.year ?? null, sized, floors, verdictInputs: vInputs }));
    downloadCsv(`chargeline-large-load-${p.loc}.csv`, t.headers.length ? t.headers : [...CSV_COLUMNS], t.rows);
  };
  const print = () => {
    count(EVENTS.print);
    setTimeout(() => window.print(), PRINT_SETTLE_MS);
  };

  return (
    <div className={classes.page} data-testid="largeload-page">
      <section className={classes.head} aria-label="Large load sizer">
        <p className={classes.eyebrow}>Battery · Large load</p>
        <h1 className={classes.title} data-testid="ll-title">Large load sizer</h1>
        <p className={classes.lede}>
          For power leads at data center developers, and the battery developers pitching them. Should this site add a battery, and how big? Pick a node, say how much load you will run and how much firm grid you can count on.
        </p>
        <p className={classes.frame} data-testid="ll-frame">{frameText(sized?.size.hoursAtFullPower ?? 0)}</p>
        <div className={`${classes.actions} ${classes.noPrint}`}>
          <Button variant="default" size="md" radius="xl" onClick={copyLink}>Copy link</Button>
          <Button variant="default" size="md" radius="xl" leftSection={<IconDownload />} onClick={download} data-testid="ll-csv">Download CSV</Button>
          <Button variant="default" size="md" radius="xl" onClick={print} data-testid="ll-print">Print</Button>
          <Button component="a" variant="default" size="md" radius="xl" href={reportHash({ loc: p.loc })} data-testid="ll-report">Open the node report</Button>
          <Button component="a" size="md" radius="xl" href={bookCallHref()} target="_blank" rel="noopener" onClick={() => { countBookCall(); count(EVENTS.call); }} data-testid="ll-call">Book a call</Button>
        </div>
        <p className={`${classes.status} ${classes.noPrint}`} role="status" aria-live="polite">{note}</p>
      </section>

      <RulesBox />

      <section className={classes.card} aria-label="Inputs">
        <div className={classes.sectionHead}>
          <h2 className={classes.h2}>Your site</h2>
          <p className={classes.sub}>Defaults are a worked example, not facts about any site. The address keeps every value, so a link carries your case.</p>
        </div>
        <Inputs p={p} set={set} years={years} year={place?.year ?? null} />
      </section>

      {curt.status === 'loading' && (
        <div data-testid="ll-loading" aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <p className={classes.status}>Reading {place?.seriesCode ?? p.loc} prices: {curt.done} of {curt.total || ''} years.</p>
          <Skeleton h={220} radius="lg" /><Skeleton h={120} radius="lg" />
        </div>
      )}
      {curt.status === 'error' && <p className={classes.notice} role="alert" data-testid="ll-error">Could not read prices for {p.loc}: {curt.message}</p>}

      {sized && nothingToCover && (
        <p className={classes.notice} data-testid="ll-nothing">
          Nothing to cover: the firm grid is as large as the load and no backup is required. Lower the firm grid or add backup hours to size a battery.
        </p>
      )}

      {sized && !nothingToCover && (
        <>
          <section className={classes.card} aria-label="A year of curtailment" data-testid="ll-curtail">
            <div className={classes.sectionHead}>
              <h2 className={classes.h2}>A year of curtailment</h2>
              <p className={classes.sub}>Each square is a day. Darker means more hours when a flexible load at {p.loc} would have been asked to cut.{seriesNote} Play the year to watch the battery carry the load.</p>
            </div>
            {view ? <YearStrip view={view} size={sized.size} through={through} onPlay={() => count(EVENTS.play)} /> : <Skeleton h={220} radius="lg" />}
          </section>

          <section aria-label="Curtailment and battery size" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className={classes.sectionHead}>
              <h2 className={classes.h2}>What it takes</h2>
              <p className={classes.sub}>Curtailment across the years on file, and the battery that covers {num(Math.round(p.cov * 100))}% of the events.</p>
            </div>
            <Tiles sized={sized} year={place?.year ?? null} />
          </section>

          <section className={classes.card} aria-label="Earnings by reserve floor" data-testid="ll-earnings">
            <div className={classes.sectionHead}>
              <h2 className={classes.h2}>What it earns on the side</h2>
              <p className={classes.sub}>The more charge you hold back for curtailment, the less the battery can trade. Each bar is a full year solved on {p.loc} prices{place?.year ? ` for ${place.year}` : ''}.</p>
            </div>
            <Earnings state={earn} size={sized.size} year={place?.year ?? null} picked={p.rf} withAncillary={p.as} locLabel={p.loc} />
          </section>

          <section className={classes.card} aria-label="Verdict" data-testid="ll-verdict">
            <div className={classes.sectionHead}>
              <h2 className={classes.h2}>Battery, generators or wait</h2>
              <p className={classes.sub}>Annual cost per MW of firm compute covered, with the {p.rf}% reserve floor. Costs are config ranges at their middle; every one is an assumption you can check in the rules box.</p>
            </div>
            {vInputs ? <Verdict inputs={vInputs} waitMonths={p.wait} locLabel={p.loc} rf={p.rf} /> : earn.status === 'error' || earn.status === 'idle' ? null : <Skeleton h={200} radius="lg" aria-busy="true" />}
          </section>

          <section className={classes.card} aria-label="Method">
            <div className={classes.sectionHead}><h2 className={classes.h2}>How this is built</h2></div>
            <ul className={classes.methodList}>
              <li><b>Curtailment</b> is a proxy from past prices, not an ERCOT record. Runs of curtailed hours within an hour of each other count as one event.</li>
              <li><b>Battery power</b> is the larger of load less firm grid and the backup share of load. <b>Energy</b> is the larger of power times the event length that covers your chosen share of events, and the backup hours.</li>
              <li><b>Earnings</b> come from the same solver as Battery &gt; Run, one year at each floor, with the load served first during curtailed intervals.</li>
              <li><b>The verdict</b> puts the battery's yearly cost (capital charge less earnings and 4CP avoided) beside generators and waiting, per MW of firm compute. The battery's capital and the one-off cost of waiting are both spread over the battery's default life and discount rate (not Deal's equity rate), so all three are yearly costs.</li>
              <li><b>Not modelled:</b> interconnection queues, gas supply, permitting time, or what the grid operator would actually order.</li>
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
