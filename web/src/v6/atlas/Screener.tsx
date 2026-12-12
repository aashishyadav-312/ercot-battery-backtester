// The screener: every node in the all-node file as a sortable, filterable table. V7: each row opens the node report, and the table
// carries what a developer screens on: premium over the hub, the P50 and P90 plan range, rank, years in the top quarter, and the
// batteries within 50 miles. The CSV has the same columns.
import { useMemo, useState } from 'react';
import { downloadCsv, num, usd } from '../../data/format';
import { placed, zoneShort } from '../../data/atlas';
import type { NodeRec, NodesFile } from '../../data/types';
import type { NodeSummary, RangeValues } from '../../v7/nodes/summary';
import { reportHash } from '../../v7/nodes/links';
import { topLabel, topPercent } from '../../v7/nodes/rank';
import { fmtSigned } from './metrics';
import { STORAGE_MILES, comingMw, matchesFilter, type Extra } from './screener';
import classes from '../../pages/Atlas.module.css';
import mine from './Atlas6.module.css';

export type Key = 'rank' | 'code' | 'hub' | 'county' | 'rev' | 'premium' | 'p50' | 'p90' | 'pct' | 'years' | 'op' | 'coming';
export const COLS: { key: Key; label: string; num?: boolean; title?: string }[] = [
  { key: 'rank', label: '#', num: true },
  { key: 'code', label: 'Node' },
  { key: 'hub', label: 'Hub' },
  { key: 'county', label: 'County' },
  { key: 'rev', label: '$/kW-yr', num: true, title: 'Perfect-foresight revenue per kW per year' },
  { key: 'premium', label: 'Premium, 12 mo', num: true, title: 'Mean monthly premium over its hub, $/kW-month, last 12 complete months' },
  { key: 'p50', label: 'P50', num: true, title: 'Day-ahead plan, median of resampled years, $/kW-yr' },
  { key: 'p90', label: 'P90', num: true, title: 'Day-ahead plan, downside case: 9 in 10 resampled years earned at least this, $/kW-yr' },
  { key: 'pct', label: 'Rank', num: true, title: 'Share of nodes this node earned more than, this year' },
  { key: 'years', label: 'Years in top 25%', num: true },
  { key: 'op', label: `MW within ${STORAGE_MILES} mi, operating`, num: true },
  { key: 'coming', label: `MW within ${STORAGE_MILES} mi, planned and queued`, num: true },
];
const PAGE = 25;
const TEXT: Key[] = ['code', 'hub', 'county'];

export const CSV_HEADERS = [
  'rank', 'node', 'load_zone', 'hub', 'county', 'nearest_city', 'usd_per_kw_yr', 'premium_usd_per_kw_month', 'premium_months', 'p90_plan_usd_per_kw_yr', 'p50_plan_usd_per_kw_yr',
  'p10_plan_usd_per_kw_yr', 'percentile', 'top_percent', 'years_in_top_25', 'years_on_file', `operating_mw_within_${STORAGE_MILES}_mi`,
  `planned_mw_within_${STORAGE_MILES}_mi`, `queue_mw_within_${STORAGE_MILES}_mi`, `planned_and_queue_mw_with_signed_agreement`, 'lat', 'lon', 'position_precision',
];

export interface Computed { summary: ReadonlyMap<string, NodeSummary> | null; ranges: ReadonlyMap<string, RangeValues | null> | null }

/** One CSV row, in CSV_HEADERS order. Numbers are the same ones the table shows, unrounded. */
export const csvRow = (r: NodeRec, e: Extra, c: Computed): (string | number | null)[] => {
  const s = c.summary?.get(r.code);
  const g = c.ranges?.get(r.code);
  return [
    r.rank, r.code, r.lz, r.hub, e.county, e.city, r.rev, s?.premium?.toFixed(3) ?? null, s ? s.premiumMonths : null, g?.p90 ?? null, g?.p50 ?? null,
    g?.p10 ?? null, s ? s.percentile : null, s ? topPercent(s.percentile) : null, s ? s.topYears : null, s ? s.yearsOn : null, e.operatingMw, e.plannedMw, e.queueMw, e.signedMw,
    r.lat, r.lon, r.prec,
  ];
};

export function Screener({ file, zone, minRev, extras, computed, selected, onSelect }: {
  file: NodesFile; zone: string | null; minRev: number; extras: Map<string, Extra>; computed: Computed; selected: string | null; onSelect: (code: string) => void;
}) {
  const [sort, setSort] = useState<{ key: Key; desc: boolean }>({ key: 'rev', desc: true });
  const [unplacedOnly, setUnplacedOnly] = useState(false);
  const [text, setText] = useState('');
  const [n, setN] = useState(PAGE);
  const none: Extra = { county: null, city: null, operatingMw: null, plannedMw: null, queueMw: null, signedMw: null };
  const ex = (r: NodeRec) => extras.get(r.code) ?? none;
  const { summary, ranges } = computed;
  const durH = file.meta.duration_h;

  const rows = useMemo(() => {
    const val = (r: NodeRec): number | string | null => {
      switch (sort.key) {
        case 'county': return ex(r).county;
        case 'hub': return r.hub;
        case 'premium': return summary?.get(r.code)?.premium ?? null;
        case 'p50': return ranges?.get(r.code)?.p50 ?? null;
        case 'p90': return ranges?.get(r.code)?.p90 ?? null;
        case 'pct': return summary?.get(r.code)?.percentile ?? null;
        case 'years': return summary?.get(r.code)?.topYears ?? null;
        case 'op': return ex(r).operatingMw;
        case 'coming': return comingMw(ex(r));
        default: return r[sort.key];
      }
    };
    return file.nodes
      .filter((r) => (!zone || r.lz === zone) && r.rev >= minRev && (!unplacedOnly || !placed(r)) && matchesFilter(r, ex(r), text))
      .sort((a, b) => {
        const x = val(a), y = val(b);
        if (x == null) return 1;
        if (y == null) return -1;
        const c = typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number);
        return sort.desc ? -c : c;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, sort, zone, minRev, unplacedOnly, text, extras, summary, ranges]);

  const click = (key: Key) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: !TEXT.includes(key) }));
  const csv = () => downloadCsv(`ercot_nodes_${file.meta.year}_${file.meta.duration_h}h.csv`, CSV_HEADERS, rows.map((r) => csvRow(r, ex(r), computed)));
  const mw = (v: number | null) => (v == null ? '–' : num(v));
  const dash = (v: number | null | undefined, f: (x: number) => string) => (v == null ? '–' : f(v));
  const open = (code: string) => { window.location.hash = reportHash(code, { durationH: durH }); };

  return (
    <section className={classes.section} aria-labelledby="table-title">
      <div className={classes.tableHead}>
        <div>
          <h2 id="table-title" className={classes.h3}>Every node</h2>
          <p className={classes.sub}>
            All {file.meta.n_nodes} resource nodes{zone ? ` in the ${zoneShort(zone)} load zone (set by the zone filter above)` : ''}, placed or not. Click a row to open the node report.
            Sort by any column and use the filter box to narrow the list.
          </p>
        </div>
        <div className={classes.tableTools}>
          <input
            type="search" className={mine.filter} placeholder="Filter by node, county, city or zone" aria-label="Filter nodes" value={text}
            onChange={(e) => { setText(e.currentTarget.value); setN(PAGE); }}
          />
          <label className={classes.check}>
            <input type="checkbox" checked={unplacedOnly} onChange={(e) => { setUnplacedOnly(e.currentTarget.checked); setN(PAGE); }} />
            Only nodes not on the map
          </label>
          <button type="button" className={classes.ghost} onClick={csv}>Download CSV</button>
        </div>
      </div>
      <div className={classes.tableBox} tabIndex={0} role="region" aria-label="All nodes table, scrolls sideways when it does not fit">
        <table className={`${classes.table} ${classes.wide}`} data-testid="node-table">
          <thead>
            <tr>
              {COLS.map((c) => (
                <th key={c.key} scope="col" className={c.num ? classes.num : undefined} title={c.title} aria-sort={sort.key === c.key ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
                  <span className={classes.thInner}>
                    <button type="button" className={classes.sortBtn} onClick={() => click(c.key)}>
                      {c.label}{sort.key === c.key ? (sort.desc ? ' ↓' : ' ↑') : ''}
                    </button>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, n).map((r) => {
              const e = ex(r);
              const s = summary?.get(r.code);
              const g = ranges?.get(r.code);
              const coming = comingMw(e);
              return (
                <tr key={r.code} data-on={r.code === selected || undefined} className={mine.openRow} onClick={(ev) => { if (!(ev.target as HTMLElement).closest('a,button')) open(r.code); }}>
                  <td className={classes.num}>{r.rank}</td>
                  <th scope="row">
                    <a className={mine.rowLink} href={reportHash(r.code, { durationH: durH })} data-testid="row-report">
                      <span className={classes.mono}>{r.code}</span>
                    </a>
                    <button type="button" className={mine.mapBtn} aria-pressed={r.code === selected} onClick={() => onSelect(r.code)} aria-label={`Show ${r.code} on the map`}>
                      {!placed(r) ? 'not on map' : r.prec === 'county' ? `map · county-level (${r.county})` : 'map'}
                    </button>
                  </th>
                  <td>{r.hub ?? '–'}</td>
                  <td>{e.county ?? '–'}</td>
                  <td className={classes.num}>{usd(r.rev, 1)}</td>
                  <td className={classes.num} data-tone={s?.premium != null ? (s.premium >= 0 ? 'up' : 'down') : undefined}>{dash(s?.premium, (v) => fmtSigned(v))}</td>
                  <td className={classes.num}>{dash(g?.p50, (v) => usd(v, 1))}</td>
                  <td className={classes.num}>{dash(g?.p90, (v) => usd(v, 1))}</td>
                  <td className={classes.num}>{topLabel(s?.percentile)}</td>
                  <td className={classes.num}>{s ? `${s.topYears} of ${s.yearsOn}` : '–'}</td>
                  <td className={classes.num}>{mw(e.operatingMw)}</td>
                  <td className={classes.num}>{mw(coming)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className={classes.tableFoot}>
        <p className={classes.small}>
          Showing {Math.min(n, rows.length)} of {rows.length}. Premium is the mean over the last 12 complete months, {summary ? 'in $/kW-month' : 'still loading'}.
          P90 (downside) and P50 are for the day-ahead plan, {ranges ? 'from months resampled across the years on file' : 'still being worked out'}.
          Battery columns count batteries within {STORAGE_MILES} miles (EIA-860M and the ERCOT queue); a dash means the node is not placed or the file did not load.
          Hubs on the same run: {file.hubs.map((h) => `${h.code} ${usd(h.rev, 1)}`).join(' · ')}.
        </p>
        {n < rows.length && (
          <div className={classes.tableTools}>
            <button type="button" className={classes.ghost} onClick={() => setN((v) => v + 100)}>Show 100 more</button>
            <button type="button" className={classes.ghost} onClick={() => setN(rows.length)}>Show all</button>
          </div>
        )}
      </div>
    </section>
  );
}
