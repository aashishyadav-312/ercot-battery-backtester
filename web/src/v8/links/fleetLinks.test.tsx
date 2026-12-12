// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { assetHref, buildFleetLinks, captureText, latestMonth, monthLabel, parseFleetMonth, type FleetAssetLite } from './fleetLinks';
import { batteryMarks, NO_LAYERS } from '../../v6/atlas/layers';
import { BatteryTable } from '../../v7/report/BatteryTable';
import { nearbyUnits } from '../../v7/assets/nearby';
import { UNITS, unit } from '../../v7/report/fixture';

window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

afterEach(cleanup);

const coyote = UNITS[0]!; // Coyote Flats BESS, operating, 4 miles from the fixture node
const ASSETS: FleetAssetLite[] = [
  { id: 'COYOTE_ESR1', name: 'Coyote Flats BESS', lat: coyote.lat, lon: coyote.lon, perKw: 3.456, capture: 0.624 },
  { id: 'NOPOS_ESR1', name: 'Goldsmith Storage', perKw: 1.2, capture: null },
  // unmatched ERCOT-named battery: no EIA unit, so nothing on the node report can point to it
  { id: 'XYZ_ESR1', name: 'XYZ_ESR1', perKw: 2, capture: 0.5 },
];

describe('fleet links', () => {
  it('reads the latest month from index.json, tolerating a missing latest and odd values', () => {
    expect(latestMonth({ months: ['2026-08', '2026-09'], latest: '2026-09' })).toBe('2026-09');
    expect(latestMonth({ months: ['2026-09', '2026-08'] })).toBe('2026-09');
    expect(latestMonth({ latest: 'soon', months: [] })).toBeNull();
    expect(latestMonth(null)).toBeNull();
    expect(parseFleetMonth({ assets: [ASSETS[0], null, 4] })).toHaveLength(1);
    expect(parseFleetMonth({})).toBeNull();
  });

  it('matches an operating unit by name and position, and nothing else', () => {
    const links = buildFleetLinks('2026-09', ASSETS);
    const hit = links.find(coyote)!;
    expect(hit).toMatchObject({ id: 'COYOTE_ESR1', month: '2026-09', perKw: 3.456, capture: 0.624, href: '#/fleet/asset?id=COYOTE_ESR1' });
    // an asset without a position matches by name alone; a null capture stays null
    expect(links.find(UNITS[1]!)).toMatchObject({ id: 'NOPOS_ESR1', capture: null });
    // planned, queue, unknown names
    expect(links.find({ ...coyote, status: 'planned' })).toBeNull();
    expect(links.find(unit('Never heard of it', 5, 100, 'operating'))).toBeNull();
    // the same name 40 km away is a different plant
    expect(links.find({ ...coyote, lat: coyote.lat + 0.4 })).toBeNull();
  });

  it('picks the nearer of two plants that share a name, and encodes odd ids', () => {
    const twins: FleetAssetLite[] = [
      { id: 'FAR', name: 'Same Name', lat: 31, lon: -101, perKw: 1, capture: 0.1 },
      { id: 'NEAR', name: 'same  name', lat: coyote.lat + 0.001, lon: coyote.lon, perKw: 2, capture: 0.2 },
    ];
    expect(buildFleetLinks('2026-09', twins).find({ ...coyote, name: 'Same Name' })?.id).toBe('NEAR');
    expect(assetHref('A B/C')).toBe('#/fleet/asset?id=A%20B%2FC');
  });

  it('words the estimate with its month, and leaves out what is missing', () => {
    expect(monthLabel('2026-09')).toBe('Sep 2026');
    expect(captureText({ perKw: 3.456, capture: 0.624, month: '2026-09' })).toBe('$3.46/kW-month, 62% capture (Sep 2026)');
    expect(captureText({ perKw: null, capture: 0.5, month: '2026-09' })).toBe('50% capture (Sep 2026)');
    expect(captureText({ perKw: null, capture: null, month: '2026-09' })).toBeNull();
  });

  it('Nodes map: an operating square gets the estimate in its tooltip and a link; others are unchanged', () => {
    const on = { ...NO_LAYERS, operating: true, planned: true };
    const plain = batteryMarks(UNITS, on);
    expect(plain.every((m) => m.href === undefined)).toBe(true);
    const marks = batteryMarks(UNITS, on, buildFleetLinks('2026-09', ASSETS));
    const m = marks.find((x) => x.title.startsWith('Coyote Flats BESS'))!;
    expect(m.href).toBe('#/fleet/asset?id=COYOTE_ESR1');
    expect(m.title).toContain('Estimated $3.46/kW-month, 62% capture (Sep 2026)');
    expect(m.title).toContain('Click to open it in Fleet.');
    expect(marks.filter((x) => x.href)).toHaveLength(2);
    expect(marks.find((x) => x.status === 'planned')!.href).toBeUndefined();
  });
});

describe('BatteryTable with the scorecard', () => {
  const units = nearbyUnits(UNITS, coyote.lat, coyote.lon, 50);
  const draw = (fleet: ReturnType<typeof buildFleetLinks> | null) => render(<MantineProvider env="test"><BatteryTable units={units} fleet={fleet} /></MantineProvider>);

  it('is the V7 table without a scorecard', () => {
    draw(null);
    expect(screen.queryAllByTestId('fleet-cell')).toHaveLength(0);
    expect(screen.queryByTestId('fleet-note')).toBeNull();
    expect(screen.getAllByRole('columnheader')).toHaveLength(8);
  });

  it('adds a Latest month column with a link for operating batteries the scorecard knows', () => {
    draw(buildFleetLinks('2026-09', ASSETS));
    expect(screen.getByRole('columnheader', { name: 'Latest month (Sep 2026)' })).toBeTruthy();
    const cells = screen.getAllByTestId('fleet-cell');
    expect(cells).toHaveLength(units.length);
    const a = screen.getByRole('link', { name: '$3.46/kW-month, 62% capture' });
    expect(a.getAttribute('href')).toBe('#/fleet/asset?id=COYOTE_ESR1');
    expect(a.getAttribute('title')).toContain('Sep 2026');
    // Goldsmith has $/kW but no capture; the rest show a dash
    expect(screen.getByRole('link', { name: '$1.20/kW-month' }).getAttribute('href')).toBe('#/fleet/asset?id=NOPOS_ESR1');
    expect(cells.filter((c) => c.textContent === '–')).toHaveLength(units.length - 2);
    expect(screen.getByTestId('fleet-note').textContent).toContain('not reported revenue');
  });

  it('keeps the V7 table when none of the batteries nearby is in the scorecard', () => {
    draw(buildFleetLinks('2026-09', [ASSETS[2]!]));
    expect(screen.queryAllByTestId('fleet-cell')).toHaveLength(0);
    expect(screen.getAllByRole('columnheader')).toHaveLength(8);
  });
});
