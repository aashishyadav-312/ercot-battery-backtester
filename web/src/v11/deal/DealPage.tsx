// Battery > Deal (`#/battery/deal`). For developers negotiating a toll, offtakers pricing one, and lenders and advisers triaging a deal:
// how does this toll compare with running the battery on the market, how much debt does each case carry, and how often would merchant have
// won in past years? The revenue is the node's range from resampled past years (v7); the finance conventions are config/finance.json,
// each with its source or the word "assumption". Replaces Economics. Plan: docs/PLAN_V11.md.
import { useEffect, useMemo, useState } from 'react';
import { Button, Skeleton } from '@mantine/core';
import { IconDownload } from '../../components/Icons';
import { compute, tornado } from '../../data/economics';
import { downloadCsv, fmtDate } from '../../data/format';
import { bookCallHref } from '../../v6/config/contact';
import { countBookCall } from '../../v6/contact/BookCall';
import { rowsToTable } from '../../v6/ui/chartCsv';
import { reportHash } from '../../v7/report/params';
import { FIN_CAVEAT } from '../config/finance';
import { BestLengthSection } from './BestLengthSection';
import { EVENTS, PRINT_ATTR, PRINT_SETTLE_MS, SOURCE_LABEL } from './config';
import { CSV_COLUMNS, dealCsvRows } from './csv';
import { DebtCard } from './DebtCard';
import { useDealParams } from './hooks';
import { Inputs } from './Inputs';
import { assumptionsOf, myStart, viewDeal } from './model';
import { useDealRange } from './range';
import { ReturnsCard } from './ReturnsCard';
import { Sources } from './Sources';
import { TollCard } from './TollCard';
import { TornadoCard } from './Tornado';
import classes from './Deal.module.css';

/** Counts a click or a view in GoatCounter (a no-op where it is not loaded). */
function count(path: string): void {
  try { (window as unknown as { goatcounter?: { count: (o: object) => void } }).goatcounter?.count({ path, title: path, event: true }); } catch { /* blocked */ }
}

export default function DealPage() {
  const [p, set] = useDealParams();
  const rangeState = useDealRange(p.loc, p.rd);
  const [note, setNote] = useState('');

  const report = rangeState.status === 'ready' ? rangeState.range : null;
  const view = useMemo(() => viewDeal(p, report), [p, report]);

  useEffect(() => { document.title = `Deal · ${p.loc} · Chargeline`; }, [p.loc]);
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

  // The tornado's base is the merchant P50 case with no debt and no haircut, so it answers "which input matters to the project".
  const sens = useMemo(() => {
    if (!view) return null;
    const res = { durationH: p.rd, revenuePerKwYr: view.range.p50, cyclesPerYear: 0 };
    return { rows: tornado(view.assumptions, res).filter((r) => r.key !== 'haircut'), base: compute(view.assumptions, res).npv };
  }, [view, p.rd]);
  const bestAssumptions = useMemo(() => (view ? { ...assumptionsOf(p), haircut: view.terms.haircut } : null), [view, p]);

  const copyLink = () => {
    const url = window.location.href;
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(() => setNote('Link copied.'), () => setNote('Could not copy. The address bar has the link.'));
    else setNote('Could not copy. The address bar has the link.');
  };
  const download = () => {
    count(EVENTS.csv);
    const t = rowsToTable(dealCsvRows(p, view));
    downloadCsv(`chargeline-deal-${p.loc}-${p.rd}h.csv`, t.headers.length ? t.headers : [...CSV_COLUMNS], t.rows);
  };
  const print = () => {
    count(EVENTS.print);
    setTimeout(() => window.print(), PRINT_SETTLE_MS);
  };

  const waiting = p.src === 'range' && (rangeState.status === 'loading');
  const noRange = p.src === 'range' && (rangeState.status === 'missing' || rangeState.status === 'thin');
  const years = rangeState.status === 'ready' ? rangeState.years.length : null;
  const through = rangeState.status === 'ready' && rangeState.through ? ` Prices on file through ${fmtDate(rangeState.through)}.` : '';

  return (
    <div className={classes.page} data-testid="deal-page">
      <section className={classes.head} aria-label="Deal check">
        <p className={classes.eyebrow}>Battery · Deal</p>
        <h1 className={classes.title} data-testid="deal-title">Deal check</h1>
        <p className={classes.lede}>
          For developers negotiating a toll, offtakers pricing one, and lenders and advisers triaging a deal. How does this toll compare with running the battery on the market, how much debt does each case support at the coverage ratios you set, and how often did merchant revenue beat the toll in resampled past years?
        </p>
        <p className={classes.frame} data-testid="deal-caveat">{FIN_CAVEAT.text}</p>
        <div className={`${classes.actions} ${classes.noPrint}`}>
          <Button variant="default" size="md" radius="xl" onClick={copyLink}>Copy link</Button>
          <Button variant="default" size="md" radius="xl" leftSection={<IconDownload />} onClick={download} data-testid="deal-csv">Download CSV</Button>
          <Button variant="default" size="md" radius="xl" onClick={print} data-testid="deal-print">Print</Button>
          <Button component="a" variant="default" size="md" radius="xl" href={reportHash({ loc: p.loc, rd: p.rd })} data-testid="deal-report">Open the node report</Button>
          <Button component="a" size="md" radius="xl" href={bookCallHref()} target="_blank" rel="noopener" onClick={() => { countBookCall(); count(EVENTS.call); }} data-testid="deal-call">Book a call</Button>
        </div>
        <p className={`${classes.status} ${classes.noPrint}`} role="status" aria-live="polite">{note}</p>
      </section>

      <section className={classes.card} aria-label="Your deal">
        <div className={classes.sectionHead}>
          <h2 className={classes.h2}>Your deal</h2>
          <p className={classes.sub}>
            Defaults are placeholders and published conventions, marked as such, not quotes from any lender or offtaker. The address keeps every value, so a link carries your case.{through}
          </p>
        </div>
        <Inputs p={p} set={set} reportYears={years} myStart={myStart(report)} />
      </section>

      {waiting && (
        <div aria-busy="true" data-testid="deal-loading" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Skeleton h={120} radius="lg" /><Skeleton h={340} radius="lg" />
        </div>
      )}
      {noRange && (
        <p className={classes.notice} data-testid="deal-norange" role="status">
          {rangeState.status === 'thin'
            ? `There is not enough price history at ${p.loc} for a ${p.rd}-hour range yet.`
            : `No range is published for ${p.loc} yet.`}
          {' '}Pick another node, or type your own yearly revenue under {SOURCE_LABEL.my}.{' '}
          <Button variant="subtle" size="compact-md" onClick={() => set({ src: 'my' })} data-testid="deal-use-mine">Use my numbers</Button>
        </p>
      )}

      {view && (
        <>
          <TollCard p={p} set={set} view={view} resampledYears={years} locLabel={p.loc} />
          <DebtCard set={set} view={view} locLabel={p.loc} />
          <ReturnsCard view={view} discountPct={p.dr} />
          {sens && <TornadoCard rows={sens.rows} base={sens.base} scenario={`${p.loc} · ${p.rd}h · merchant P50`} />}
          {bestAssumptions && <BestLengthSection p={p} set={set} assumptions={bestAssumptions} />}
        </>
      )}

      <Sources />
    </div>
  );
}
