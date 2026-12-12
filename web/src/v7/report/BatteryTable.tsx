// The units inside the ring, nearest first. A queue project placed at its county centre shows "~" before its distance.
import { useMemo, useState } from 'react';
import { Button, ScrollArea, Table } from '@mantine/core';
import { num } from '../../data/format';
import { onlineLabel } from '../../v6/atlas/layers';
import type { NearbyUnit } from '../assets/nearby';
import { captureText, monthLabel, type FleetLinks } from '../../v8/links/fleetLinks';
import { PRINT_ROWS, TABLE_ROWS_SHOWN } from './config';
import classes from './Report.module.css';

const STATUS = { operating: 'Operating', planned: 'Planned', queue: 'Queue' } as const;
export const SOURCE_SHORT: Record<string, string> = { eia860m: 'EIA-860M', 'ercot-gis': 'ERCOT GIS' };

export const statusText = (u: Pick<NearbyUnit, 'status' | 'ia'>): string => `${STATUS[u.status]}${u.ia ? ', IA signed' : ''}`;

/**
 * `fleet` (V8) adds a "Latest month" column for the operating batteries that have a Fleet page: estimated $/kW-month and energy
 * capture, linked to the page. Without the scorecard, or when none of these units is in it, the table is the V7 table.
 */
export function BatteryTable({ units, fleet = null }: { units: readonly NearbyUnit[]; fleet?: FleetLinks | null }) {
  const [all, setAll] = useState(false);
  const shown = all ? units : units.slice(0, TABLE_ROWS_SHOWN);
  const links = useMemo(() => new Map(units.map((u) => [u, fleet?.find(u) ?? null])), [units, fleet]);
  const showFleet = [...links.values()].some(Boolean);
  const mw = units.reduce((s, u) => s + u.mw, 0);
  const withMwh = units.filter((u) => u.mwh !== null);
  const mwh = withMwh.reduce((s, u) => s + (u.mwh ?? 0), 0);
  return (
    <div className={classes.tableWrap}>
      <ScrollArea type="auto">
        <Table verticalSpacing={6} horizontalSpacing="sm" fz="sm" miw={640} data-testid="battery-table" className={classes.table}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th scope="col">Name</Table.Th><Table.Th scope="col">Owner</Table.Th>
              <Table.Th scope="col" ta="right">MW</Table.Th><Table.Th scope="col" ta="right">MWh</Table.Th>
              <Table.Th scope="col">Status</Table.Th><Table.Th scope="col">Online or COD</Table.Th>
              <Table.Th scope="col" ta="right">Miles</Table.Th><Table.Th scope="col">Source</Table.Th>
              {showFleet && <Table.Th scope="col">{`Latest month${fleet ? ` (${monthLabel(fleet.month)})` : ''}`}</Table.Th>}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {shown.map((u, i) => (
              <Table.Tr key={`${u.status}-${u.name}-${i}`} data-status={u.status}>
                <Table.Th scope="row" fw={500}>{u.name}</Table.Th>
                <Table.Td>{u.owner || '–'}</Table.Td>
                <Table.Td ta="right" className={classes.tnum}>{num(u.mw)}</Table.Td>
                <Table.Td ta="right" className={classes.tnum}>{u.mwh === null ? '–' : num(u.mwh)}</Table.Td>
                <Table.Td><span className={classes.status} data-status={u.status}>{statusText(u)}</span></Table.Td>
                <Table.Td className={classes.tnum}>{onlineLabel(u.online)}</Table.Td>
                <Table.Td ta="right" className={classes.tnum}>{u.approx ? '~' : ''}{num(u.distanceMi)}</Table.Td>
                <Table.Td className={classes.mono} style={{ whiteSpace: 'nowrap' }}>{SOURCE_SHORT[u.source] ?? u.source}</Table.Td>
                {showFleet && <Table.Td data-testid="fleet-cell" style={{ whiteSpace: 'nowrap' }}><FleetCell link={links.get(u) ?? null} /></Table.Td>}
              </Table.Tr>
            ))}
          </Table.Tbody>
          <Table.Tfoot>
            <Table.Tr>
              <Table.Th scope="row">{units.length} {units.length === 1 ? 'project' : 'projects'}</Table.Th>
              <Table.Td />
              <Table.Td ta="right" className={classes.tnum}>{num(mw)}</Table.Td>
              <Table.Td ta="right" className={classes.tnum}>{withMwh.length ? num(mwh) : '–'}</Table.Td>
              <Table.Td colSpan={showFleet ? 5 : 4} className={classes.footnote}>{withMwh.length ? `MWh is known for ${withMwh.length} of ${units.length}.` : 'No MWh given.'}</Table.Td>
            </Table.Tr>
          </Table.Tfoot>
        </Table>
      </ScrollArea>
      {units.length > TABLE_ROWS_SHOWN && (
        <Button variant="subtle" color="gray" size="compact-md" onClick={() => setAll(!all)} className={classes.noPrint} aria-expanded={all}>
          {all ? 'Show fewer' : `Show all ${units.length}`}
        </Button>
      )}
      <p className={`${classes.footnote} ${classes.rowNote}`}>The sheet lists the nearest {PRINT_ROWS} of {units.length}. Download CSV for all of them.</p>
      {showFleet && <p className={classes.footnote} data-testid="fleet-note">Latest month is the Fleet scorecard&apos;s estimate from ERCOT&apos;s 60-day disclosure, not reported revenue. Capture is energy revenue over what the node offered. Click for the battery&apos;s page.</p>}
      {units.some((u) => u.approx) && <p className={classes.footnote}>~ means the ERCOT queue lists only a county, so the project sits at the county centre and its distance is approximate.</p>}
    </div>
  );
}

function FleetCell({ link }: { link: ReturnType<FleetLinks['find']> }) {
  if (!link) return <>–</>;
  const text = captureText(link);
  if (!text) return <a href={link.href}>Fleet page</a>;
  const [main] = text.split(' (');
  return <a href={link.href} title={`${text}. Opens this battery in the Fleet scorecard.`}>{main}</a>;
}
