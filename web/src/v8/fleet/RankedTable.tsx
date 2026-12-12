// The ranked table: every battery in the month, with filters (zone, length, owner, search), sortable columns and a CSV of what is shown.
// Each row opens the battery's page. Money is always $/kW-month and always estimated (the page says so above and in the caveats).
import { useMemo, useState } from 'react';
import { NativeSelect } from '@mantine/core';
import { downloadCsv, num, pct, usd } from '../../data/format';
import { MoveArrow } from '../../components/live/MoveArrow';
import { CAPTURE_FLAG, DURATION_BUCKETS, PAGE_ROWS, UNKNOWN_ZONE, ZONES } from './config';
import {
  CSV_HEADERS, NO_FILTERS, ancillaryPerKw, assetHash, csvRows, durationH, energyPerKw, firstDirection, matches, monthLabel, ownerName, ownersOf,
  partialDays, rankChange, sortAssets, zoneName, zoneOf, type Filters, type Sort, type SortKey,
} from './model';
import type { FleetAsset, FleetMonth } from './types';
import atlas from '../../pages/Atlas.module.css';
import classes from './Fleet.module.css';

const COLS: { key: SortKey; label: string; num?: boolean; title?: string }[] = [
  { key: 'rank', label: '#', num: true },
  { key: 'change', label: 'Move', num: true, title: 'Places up or down the ranking since last month' },
  { key: 'name', label: 'Battery' },
  { key: 'owner', label: 'Owner' },
  { key: 'zone', label: 'Zone' },
  { key: 'mw', label: 'MW / MWh', num: true },
  { key: 'energy', label: 'Energy', num: true, title: 'Estimated energy, $/kW-month' },
  { key: 'as', label: 'AS', num: true, title: 'Estimated ancillary services, $/kW-month' },
  { key: 'perKw', label: 'Total', num: true, title: 'Estimated total, $/kW-month' },
  { key: 'opportunity', label: 'Node offered', num: true, title: 'Perfect-foresight energy at its node for a battery of the same length, $/kW-month' },
  { key: 'capture', label: 'Energy capture', num: true, title: 'Estimated energy divided by what the node offered. Ancillary services are not in it.' },
];

function Move({ a }: { a: FleetAsset }) {
  const c = rankChange(a);
  if (a.rank == null) return <span className={classes.dim}>unranked</span>;
  if (a.rankPrev == null) return <span className={classes.dim}>new</span>;
  if (c === 0 || c == null) return <span className={classes.flat}>–</span>;
  return (
    <span className={c > 0 ? classes.up : classes.down}>
      <MoveArrow dir={c > 0 ? 'up' : 'down'} />
      <span className={classes.srOnly}>{c > 0 ? 'up ' : 'down '}</span>
      {Math.abs(c)}
    </span>
  );
}

export function RankedTable({ month, file }: { month: string; file: FleetMonth }) {
  const assets = file.assets;
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [sort, setSort] = useState<Sort>({ key: 'rank', desc: false });
  const [shown, setShown] = useState(PAGE_ROWS);
  const owners = useMemo(() => ownersOf(assets), [assets]);
  const zones = useMemo(() => [...ZONES, UNKNOWN_ZONE].filter((z) => assets.some((a) => zoneOf(a) === z)), [assets]);
  const rows = useMemo(() => sortAssets(assets.filter((a) => matches(a, filters)), sort), [assets, filters, sort]);

  const set = (patch: Partial<Filters>) => { setFilters((f) => ({ ...f, ...patch })); setShown(PAGE_ROWS); };
  const click = (key: SortKey) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: firstDirection(key) }));
  const open = (id: string) => { window.location.hash = assetHash(id); };
  const filtered = rows.length !== assets.length;

  return (
    <section className={atlas.section} aria-labelledby="fleet-table-title" style={{ paddingTop: 0 }}>
      <div className={atlas.tableHead}>
        <div>
          <h2 id="fleet-table-title" className={atlas.h3}>Every battery, {monthLabel(month)}</h2>
          <p className={atlas.sub}>
            Ranked by estimated total $/kW-month. Move is the change in rank since last month. A battery with under half the month's data is unranked and left out of the medians. Energy capture is energy only: what the battery earned from energy
            divided by what its node offered a battery of the same length. Click a row to open the battery.
          </p>
        </div>
        <div className={atlas.tableTools}>
          <button type="button" className={atlas.ghost} onClick={() => downloadCsv(`chargeline_fleet_${month}.csv`, CSV_HEADERS, csvRows(month, rows))}>Download CSV</button>
        </div>
      </div>

      <div className={classes.filters} role="group" aria-label="Filter the table">
        <NativeSelect label="Zone" size="sm" value={filters.zone} onChange={(e) => set({ zone: e.currentTarget.value })}
          data={[{ value: '', label: 'All zones' }, ...zones.map((z) => ({ value: z, label: zoneName(z) }))]} />
        <NativeSelect label="Length" size="sm" value={filters.duration} onChange={(e) => set({ duration: e.currentTarget.value as Filters['duration'] })}
          data={[{ value: '', label: 'Any length' }, ...DURATION_BUCKETS.map((b) => ({ value: b.id, label: b.label }))]} />
        <NativeSelect label="Owner" size="sm" value={filters.owner} onChange={(e) => set({ owner: e.currentTarget.value })}
          data={[{ value: '', label: 'All owners' }, ...owners.map((o) => ({ value: o, label: o }))]} />
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 14, fontWeight: 500 }}>
          Search
          <input type="search" className={classes.search} placeholder="Battery, owner, node or county" value={filters.text} onChange={(e) => set({ text: e.currentTarget.value })} />
        </label>
        {filtered && <button type="button" className={atlas.ghost} onClick={() => { setFilters(NO_FILTERS); setShown(PAGE_ROWS); }}>Clear filters</button>}
      </div>

      <div className={atlas.tableBox} tabIndex={0} role="region" aria-label="Ranked batteries table, scrolls sideways when it does not fit">
        <table className={`${atlas.table} ${atlas.wide}`} data-testid="fleet-table">
          <thead>
            <tr>
              {COLS.map((c) => (
                <th key={c.key} scope="col" className={c.num ? atlas.num : undefined} title={c.title} aria-sort={sort.key === c.key ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
                  <span className={atlas.thInner}>
                    <button type="button" className={atlas.sortBtn} onClick={() => click(c.key)}>{c.label}{sort.key === c.key ? (sort.desc ? ' ↓' : ' ↑') : ''}</button>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, shown).map((a) => {
              const len = durationH(a);
              return (
                <tr key={a.id} className={classes.openRow} data-testid="fleet-row" onClick={(ev) => { if (!(ev.target as HTMLElement).closest('a,button')) open(a.id); }}>
                  <td className={atlas.num}>{a.rank ?? '–'}</td>
                  <td className={atlas.num}><Move a={a} /></td>
                  <th scope="row">
                    <a className={classes.rowLink} href={assetHash(a.id)}>
                      <span className={classes.rowName}>{a.name}</span>
                      <span className={classes.rowSub}>{a.node ?? a.id}{a.county ? ` · ${a.county}` : ''}</span>
                      {partialDays(a, file, month) && <span className={classes.rowSub} data-testid="fleet-days">{partialDays(a, file, month)}</span>}
                    </a>
                  </th>
                  <td className={a.owner ? undefined : classes.dim} title={a.owner ? undefined : 'No owner: this battery could not be matched to an EIA-860M unit'}>{ownerName(a)}</td>
                  <td>{zoneName(zoneOf(a))}</td>
                  <td className={atlas.num}>{num(a.mw)}{a.mwh != null ? ` / ${num(a.mwh)}` : ''}{len != null ? <span className={classes.dim}> · {len} h</span> : null}</td>
                  <td className={atlas.num}>{usd(energyPerKw(a), 2)}</td>
                  <td className={atlas.num}>{usd(ancillaryPerKw(a), 2)}</td>
                  <td className={atlas.num}><b>{usd(a.perKw, 2)}</b></td>
                  <td className={atlas.num}>{usd(a.opportunity, 2)}</td>
                  <td className={atlas.num}>
                    {pct(a.capture, 0)}
                    {a.capture != null && a.capture > CAPTURE_FLAG && <span className={classes.flag} title="Above 110%: usually a node mismatch or a part month, so read it with care">check</span>}
                  </td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={COLS.length} className={classes.dim}>No battery matches these filters.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className={atlas.tableFoot}>
        <p className={atlas.small} data-testid="fleet-table-count">Showing {Math.min(shown, rows.length)} of {rows.length}{filtered ? ` (${assets.length} in the fleet)` : ''}. All dollar figures are estimates.</p>
        {shown < rows.length && (
          <div className={atlas.tableTools}>
            <button type="button" className={atlas.ghost} onClick={() => setShown((n) => n + PAGE_ROWS * 4)}>Show more</button>
            <button type="button" className={atlas.ghost} onClick={() => setShown(rows.length)}>Show all</button>
          </div>
        )}
      </div>
    </section>
  );
}
