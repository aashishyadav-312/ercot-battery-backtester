// The screener: every node in the all-node file as a sortable, filterable table. v6 adds County, Nearest city and the storage
// within 25 km (operating and planned MW, from `nearbyBatteries`), and a filter box. The CSV has the same columns.
import { useMemo, useState } from 'react';
import { Info } from '../../components/Info';
import { TERMS } from '../../copy/terms';
import { downloadCsv, num, pct, usd } from '../../data/format';
import { placed, ratioOf, zoneShort } from '../../data/atlas';
import type { NodeRec, NodesFile } from '../../data/types';
import { STORAGE_KM, matchesFilter, type Extra } from './screener';
import classes from '../../pages/Atlas.module.css';
import mine from './Atlas6.module.css';

const fmtRatio = (r: number | null) => (r == null ? '–' : `${r.toFixed(2)}x`);

export type Key =
  | 'rank' | 'code' | 'lz' | 'county' | 'city' | 'rev' | 'vs_hub' | 'da_rev' | 'capture' | 'top10' | 'cycles' | 'spread' | 'corr_hub' | 'op' | 'pl';
export const COLS: { key: Key; label: string; term?: string; num?: boolean }[] = [
  { key: 'rank', label: '#', num: true },
  { key: 'code', label: 'Node' },
  { key: 'lz', label: 'Load zone' },
  { key: 'county', label: 'County' },
  { key: 'city', label: 'Nearest city' },
  { key: 'rev', label: TERMS.revenueUnit.label, term: 'usd_per_kw_yr', num: true },
  { key: 'vs_hub', label: 'vs hub', num: true },
  { key: 'da_rev', label: TERMS.dayAheadPlan.label, term: 'da', num: true },
  { key: 'capture', label: TERMS.captureRate.label, term: 'capture_rate', num: true },
  { key: 'top10', label: TERMS.top10DayShare.label, term: 'top10_day_share', num: true },
  { key: 'cycles', label: 'Cycles', term: 'cycles', num: true },
  { key: 'spread', label: 'Spread', term: 'spread_captured', num: true },
  { key: 'corr_hub', label: 'Corr. hub', term: 'corr_hub', num: true },
  { key: 'op', label: `Operating MW within ${STORAGE_KM} km`, num: true },
  { key: 'pl', label: `Planned MW within ${STORAGE_KM} km`, num: true },
];
const PAGE = 25;
const TEXT: Key[] = ['code', 'lz', 'county', 'city', 'rank'];

export const CSV_HEADERS = [
  'rank', 'node', 'load_zone', 'county', 'nearest_city', 'hub', 'usd_per_kw_yr', 'vs_hub', 'da_scheduled_usd_per_kw_yr', 'capture_rate', 'top10_share', 'cycles', 'spread_usd_mwh',
  'corr_hub', `operating_mw_within_${STORAGE_KM}_km`, `planned_mw_within_${STORAGE_KM}_km`, 'lat', 'lon', 'position_precision',
];

/** One CSV row, in CSV_HEADERS order. */
export const csvRow = (r: NodeRec, e: Extra, hubs: Map<string, number>): (string | number | null)[] => [
  r.rank, r.code, r.lz, e.county, e.city, r.hub, r.rev, ratioOf(r, hubs)?.toFixed(3) ?? null, r.da_rev, r.capture, r.top10, r.cycles, r.spread, r.corr_hub,
  e.operatingMw, e.plannedMw, r.lat, r.lon, r.prec,
];

export function Screener({ file, hubs, zone, minRev, extras, selected, onSelect }: {
  file: NodesFile; hubs: Map<string, number>; zone: string | null; minRev: number; extras: Map<string, Extra>; selected: string | null; onSelect: (code: string) => void;
}) {
  const [sort, setSort] = useState<{ key: Key; desc: boolean }>({ key: 'rev', desc: true });
  const [unplacedOnly, setUnplacedOnly] = useState(false);
  const [text, setText] = useState('');
  const [n, setN] = useState(PAGE);
  const none: Extra = { county: null, city: null, operatingMw: null, plannedMw: null };
  const ex = (r: NodeRec) => extras.get(r.code) ?? none;

  const rows = useMemo(() => {
    const val = (r: NodeRec): number | string | null => {
      switch (sort.key) {
        case 'vs_hub': return ratioOf(r, hubs);
        case 'county': return ex(r).county;
        case 'city': return ex(r).city;
        case 'op': return ex(r).operatingMw;
        case 'pl': return ex(r).plannedMw;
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
  }, [file, hubs, sort, zone, minRev, unplacedOnly, text, extras]);

  const click = (key: Key) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: !TEXT.includes(key) }));
  const csv = () => downloadCsv(`ercot_nodes_${file.meta.year}_${file.meta.duration_h}h.csv`, CSV_HEADERS, rows.map((r) => csvRow(r, ex(r), hubs)));
  const mw = (v: number | null) => (v == null ? '–' : num(v));

  return (
    <section className={classes.section} aria-labelledby="table-title">
      <div className={classes.tableHead}>
        <div>
          <h2 id="table-title" className={classes.h3}>Every node</h2>
          <p className={classes.sub}>
            All {file.meta.n_nodes} resource nodes{zone ? ` in the ${zoneShort(zone)} load zone (set by the zone filter above)` : ''}, placed or not.
            Sort by any column, type in the filter box to narrow the list, and select a node to show it on the map.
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
      <div className={classes.tableBox} tabIndex={0} role="region" aria-label="All located nodes table, scrolls sideways when it does not fit">
        <table className={`${classes.table} ${classes.wide}`} data-testid="node-table">
          <thead>
            <tr>
              {COLS.map((c) => (
                <th key={c.key} scope="col" className={c.num ? classes.num : undefined} aria-sort={sort.key === c.key ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
                  <span className={classes.thInner}>
                    <button type="button" className={classes.sortBtn} onClick={() => click(c.key)}>
                      {c.label}{sort.key === c.key ? (sort.desc ? ' ↓' : ' ↑') : ''}
                    </button>
                    {c.term && <Info terms={c.term} size={12} />}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, n).map((r) => {
              const e = ex(r);
              return (
                <tr key={r.code} data-on={r.code === selected || undefined}>
                  <td className={classes.num}>{r.rank}</td>
                  <th scope="row">
                    <button type="button" className={classes.rowBtn} aria-pressed={r.code === selected} onClick={() => onSelect(r.code)}>
                      <span className={classes.mono}>{r.code}</span>
                      {!placed(r) ? <span className={classes.topSub}>not on map</span> : r.prec === 'county' && <span className={classes.topSub}>county-level ({r.county})</span>}
                    </button>
                  </th>
                  <td>{r.lz ?? '–'}</td>
                  <td>{e.county ?? '–'}</td>
                  <td>{e.city ?? '–'}</td>
                  <td className={classes.num}>{usd(r.rev, 1)}</td>
                  <td className={classes.num}>{fmtRatio(ratioOf(r, hubs))}</td>
                  <td className={classes.num}>{usd(r.da_rev, 1)}</td>
                  <td className={classes.num}>{pct(r.capture)}</td>
                  <td className={classes.num}>{pct(r.top10)}</td>
                  <td className={classes.num}>{num(r.cycles)}</td>
                  <td className={classes.num}>{usd(r.spread, 0)}</td>
                  <td className={classes.num}>{r.corr_hub == null ? '–' : num(r.corr_hub, 2)}</td>
                  <td className={classes.num}>{mw(e.operatingMw)}</td>
                  <td className={classes.num}>{mw(e.plannedMw)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className={classes.tableFoot}>
        <p className={classes.small}>
          Showing {Math.min(n, rows.length)} of {rows.length}. Storage columns count EIA-860M batteries within {STORAGE_KM} km of the node; a dash means the node is not placed or the battery file did not load.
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
