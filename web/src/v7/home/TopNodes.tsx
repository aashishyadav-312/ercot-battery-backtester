// "Top nodes now": ten nodes worth a look, each a row that opens its report. Part of Home (V7 Step 7); the tour's second step points here.
import { useRef } from 'react';
import type { NodesFile } from '../../data/types';
import { usd, yearLabel } from '../../data/format';
import { useLive, useMeta } from '../data/live';
import { useNearScreen } from '../../v6/home/useCardData';
import { reportHash } from '../nodes/links';
import { topLabel } from '../nodes/rank';
import { PER_KW_PER_YEAR } from '../../copy/terms';
import { TOP_COUNT, TOP_DURATION_H, fallbackRows, parseTop, sparkFromReport, sparkPoints, type TopRow, type TopSource } from './topNodes';
import classes from './TopNodes.module.css';

const longDate = (iso: string | undefined) => {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null;
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : null;
};

function Spark({ values, label }: { values: readonly number[] | null; label: string }) {
  if (!values) return <span className={classes.none} aria-label={`${label}: not available`}>–</span>;
  const W = 116, H = 40;
  const { points, zeroY } = sparkPoints(values, W, H);
  const last = values[values.length - 1];
  return (
    <svg className={classes.spark} width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: ${values.length} months, latest ${last >= 0 ? '+' : '−'}${usd(Math.abs(last), 2)} per kW`}>
      <line x1="0" x2={W} y1={zeroY} y2={zeroY} className={classes.zero} />
      <polyline points={points} className={classes.line} pathLength={1} />
    </svg>
  );
}

/** One row. A row with no sparkline yet reads its report file once it is near the screen. */
function Row({ i, row }: { i: number; row: TopRow }) {
  const ref = useRef<HTMLTableRowElement>(null);
  const near = useNearScreen(ref);
  const report = useLive<unknown>(near && row.spark == null ? `reports/nodes/${row.code}.json` : null);
  const spark = row.spark ?? sparkFromReport(report.data);
  const href = reportHash(row.code, { durationH: TOP_DURATION_H });
  return (
    <tr ref={ref} data-testid="top-row">
      <td className={classes.rank}>{i + 1}</td>
      <th scope="row"><a className={classes.code} href={href}>{row.code}</a></th>
      <td>{row.hub ?? '–'}</td>
      <td>{row.county ?? '–'}</td>
      <td className={classes.num} data-testid="top-value">{usd(row.value, 1)}</td>
      <td className={classes.num}>{topLabel(row.percentile)}</td>
      <td><Spark values={spark} label={`${row.code} premium over its hub`} /></td>
      <td><a className={classes.open} href={href} aria-label={`Open the report for ${row.code}`}>Open report <span aria-hidden="true">›</span></a></td>
    </tr>
  );
}

export function TopNodes({ fallback }: { fallback: NodesFile }) {
  const top = useLive<unknown>('reports/top.json');
  const meta = useMeta();
  const fromReports = top.data !== undefined ? parseTop(top.data) : [];
  const published = fromReports.length > 0;
  const loading = top.loading;
  const rows = published ? fromReports : loading ? [] : fallbackRows(fallback, TOP_COUNT);
  const src: TopSource = published ? 'range' : 'year';
  const through = longDate(meta?.through.nodeRuns ?? meta?.through.prices);
  return (
    <section className={classes.card} aria-labelledby="top-nodes-title" data-tour="home-range" data-testid="top-nodes">
      <div className={classes.head}>
        <div>
          <p className={classes.label}>Top nodes now · {TOP_DURATION_H}-hour · day-ahead plan</p>
          <h2 id="top-nodes-title" className={classes.title}>Ten nodes worth a look</h2>
        </div>
        <p className={classes.sub}>
          {src === 'range' ? 'Ranked by P50 range' : `Ranked by ${yearLabel(fallback.meta.year)} plan revenue`}{through ? ` · Data through ${through}` : ''}
        </p>
      </div>
      <div className={classes.box} tabIndex={0} role="region" aria-label="Top nodes table, scrolls sideways when it does not fit">
        <table className={classes.table}>
          <thead>
            <tr>
              <th scope="col">#</th><th scope="col">Node</th><th scope="col">Hub</th><th scope="col">County</th>
              <th scope="col" className={classes.num}>{src === 'range' ? 'P50' : 'Plan'}, {PER_KW_PER_YEAR}</th>
              <th scope="col" className={classes.num}>Rank</th>
              <th scope="col">Premium, 12 months</th>
              <th scope="col"><span className={classes.srOnly}>Report</span></th>
            </tr>
          </thead>
          <tbody>{rows.map((r, i) => <Row key={r.code} i={i} row={r} />)}</tbody>
        </table>
      </div>
      {loading && <p className={classes.wait} role="status">Loading the list…</p>}
      <p className={classes.note}>
        {src === 'range'
          ? 'P50 is the middle case of a range built by resampling months from past years. A range from the past, not a forecast. '
          : 'The P50 range is not published yet, so this list uses the year to date. '}
        <a href="#/nodes">See every node</a>
      </p>
    </section>
  );
}
