// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import type { NodeIndex } from '../../v4/geo/types';
import { runSearch } from '../../v6/search/search';
import type { AtlasFile } from '../../v6/atlas/years';
import { nearNote, reportHash } from './links';
import { nearestWithReport, parseReportCodes } from './nearestReport';
import { homeFile } from './runFiles';
import { NearestNote } from './NearestNote';
import SiteRedirect, { readSite } from './SiteRedirect';

const loaded = vi.hoisted(() => ({ index: null as unknown, codes: null as Set<string> | null }));
vi.mock('../../v4/geo/load', async (orig) => ({ ...(await orig<typeof import('../../v4/geo/load')>()), loadNodeIndex: async () => loaded.index }));
vi.mock('./nearestReport', async (orig) => ({ ...(await orig<typeof import('./nearestReport')>()), loadReportCodes: async () => loaded.codes }));

afterEach(cleanup);
beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
});
const node = (lat: number, lon: number) => ({ lat, lon, county: 'Ector', nearestCity: 'Odessa', cityKm: 5, kind: 'node' as const, precision: 'plant' as const, hub: 'HB_WEST' });
// A is the closest node to (31.8, -102.4), B is about 14 miles further north, and HB_WEST is a hub (never a "nearest node").
const INDEX: NodeIndex = { A: node(31.85, -102.4), B: node(32.05, -102.4), C: node(35, -101), HB_WEST: { ...node(31.8, -102.4), kind: 'hub' } };

describe('report addresses', () => {
  it('names the node and keeps the battery length only when the report has it', () => {
    expect(reportHash('COYOTE_ESS1')).toBe('#/nodes/report?loc=COYOTE_ESS1');
    expect(reportHash('X', { durationH: 2 })).toBe('#/nodes/report?loc=X&rd=2');
    expect(reportHash('X', { durationH: 3 })).toBe('#/nodes/report?loc=X');
    expect(reportHash('X', { durationH: null })).toBe('#/nodes/report?loc=X');
  });
  it('carries the place the visitor searched for, and reads it back', () => {
    const h = reportHash('X', { durationH: 4, near: { place: 'Ector County', miles: 6.04 } });
    expect(h).toBe('#/nodes/report?loc=X&rd=4&np=Ector+County&nd=6');
    expect(nearNote(h.slice(h.indexOf('?') + 1))).toEqual({ place: 'Ector County', miles: 6 });
    expect(nearNote('loc=X')).toBeNull();
    expect(nearNote('np=&nd=3')).toBeNull();
    expect(nearNote('np=Odessa&nd=abc')).toBeNull();
    expect(nearNote(`np=${'x'.repeat(200)}&nd=1`)!.place).toHaveLength(80);
  });
});

describe('the nearest node with a report', () => {
  it('skips hubs and, when the report list is known, nodes without a report', () => {
    const near = nearestWithReport(INDEX, null, 31.8, -102.4)!;
    expect(near.code).toBe('A');
    expect(near.miles).toBeCloseTo(3.5, 0);
    expect(nearestWithReport(INDEX, new Set(['B', 'C']), 31.8, -102.4)!.code).toBe('B');
    expect(nearestWithReport(INDEX, new Set(['NOPE']), 31.8, -102.4)).toBeNull();
    expect(nearestWithReport({}, null, 31, -100)).toBeNull();
  });
  it('reads the report list only when it is a list', () => {
    expect([...parseReportCodes({ codes: ['A', 'B', 3], durations: [1, 2, 4] })!]).toEqual(['A', 'B']);
    expect(parseReportCodes({})).toBeNull();
    expect(parseReportCodes(null)).toBeNull();
  });
});

describe('#/site opens the nearest report', () => {
  beforeEach(() => { loaded.index = INDEX; loaded.codes = null; });
  const hash = (q: string) => { window.location.hash = `#/site?${q}`; };
  it('reads the point, the place and the battery length from the address', () => {
    expect(readSite('#/site?lat=31.8&lon=-102.4&place=Ector%20County&dur=4')).toEqual({ lat: 31.8, lon: -102.4, place: 'Ector County', durationH: 4 });
    expect(readSite('#/site?lat=31.8&lon=-102.4')).toEqual({ lat: 31.8, lon: -102.4, place: '31.80, -102.40', durationH: null });
    expect(readSite('#/site?lat=x&lon=-102.4')).toBeNull();
    expect(readSite('#/site')).toBeNull();
  });
  it('goes to the report of the nearest node, naming the place and the distance', async () => {
    hash('lat=31.8&lon=-102.4&place=Ector%20County&dur=2&year=2025');
    const go = vi.fn();
    render(<MantineProvider><SiteRedirect go={go} /></MantineProvider>);
    expect(screen.getByRole('status').textContent).toContain('Finding the nearest node');
    await waitFor(() => expect(go).toHaveBeenCalledTimes(1));
    const to = go.mock.calls[0][0] as string;
    expect(to.startsWith('#/nodes/report?loc=A&rd=2&np=Ector+County&nd=')).toBe(true);
  });
  it('uses the nearest node that has a report', async () => {
    loaded.codes = new Set(['B']);
    hash('lat=31.8&lon=-102.4');
    const go = vi.fn();
    render(<MantineProvider><SiteRedirect go={go} /></MantineProvider>);
    await waitFor(() => expect(go).toHaveBeenCalled());
    expect(go.mock.calls[0][0]).toContain('loc=B');
  });
  it('says so, and links to the map, when there is no point or no node', async () => {
    hash('lat=nope');
    const go = vi.fn();
    render(<MantineProvider><SiteRedirect go={go} /></MantineProvider>);
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('No node with a report'));
    expect(screen.getByRole('link', { name: /Nodes map/ }).getAttribute('href')).toBe('#/nodes');
    expect(go).not.toHaveBeenCalled();
  });
});

describe('the "Nearest node to" note', () => {
  it('shows the place and the distance from the address, and nothing without them', () => {
    const { rerender } = render(<NearestNote query="loc=A&np=Ector+County&nd=6.2" />);
    expect(screen.getByTestId('nearest-note').textContent).toContain('Nearest node to Ector County, 6.2 miles');
    rerender(<NearestNote query="loc=A&np=Odessa&nd=1" />);
    expect(screen.getByTestId('nearest-note').textContent).toContain('Odessa, 1 mile.');
    rerender(<NearestNote query="loc=A" />);
    expect(screen.queryByTestId('nearest-note')).toBeNull();
  });
});

describe('search ends at a report', () => {
  const locations = [{ code: 'COYOTE_ESS1', kind: 'node' as const, lz: 'LZ_WEST', hub: 'HB_WEST', years: [2025] }, { code: 'HB_WEST', kind: 'hub' as const, lz: null, hub: null, years: [2025] }] as never;
  it('a node: the first action is Open report, then Run a battery, Show on map and Prices', () => {
    const r = runSearch('coyote', { locations, places: null }, 'dur=4&mw=50');
    expect(r[0].actions.map((a) => a.label)).toEqual(['Open report', 'Run a battery', 'Show on map', 'Prices']);
    expect(r[0].actions[0].href).toBe('#/nodes/report?loc=COYOTE_ESS1&rd=4');
    expect(runSearch('coyote', { locations, places: null })[0].actions[0].href).toBe('#/nodes/report?loc=COYOTE_ESS1');
    // a hub has a report too
    expect(runSearch('hb_west', { locations, places: null })[0].actions[0].label).toBe('Open report');
  });
  it('a point opens the nearest node report through #/site', () => {
    const r = runSearch('31.8, -102.4', { locations, places: null });
    expect(r[0].actions[0]).toEqual({ label: 'Open report', href: '#/site?lat=31.8000&lon=-102.4000' });
    expect(r[0].actions.map((a) => a.label)).not.toContain('Open site report');
  });
});

describe('Home reads one file', () => {
  const f = (year: number, durationH: number): AtlasFile => ({ year, durationH, file: `nodes_${year}_${durationH}h.json` });
  it('the latest year at 2 hours, else the latest file there is', () => {
    expect(homeFile([f(2024, 2), f(2025, 2), f(2026, 1), f(2026, 4)])).toEqual(f(2025, 2));
    expect(homeFile([f(2024, 2), f(2026, 2)])).toEqual(f(2026, 2));
    expect(homeFile([f(2025, 4), f(2026, 1)])).toEqual(f(2026, 1));
    expect(homeFile([])).toBeNull();
  });
});
