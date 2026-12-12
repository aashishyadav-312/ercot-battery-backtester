// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { HomeView } from './Home';
import { pct, usd } from '../data/format';
import type { IndexRun, LocationsFile, NodesFile, TexasGeo } from '../data/types';
import { retiredIn } from '../copy/retired';
import { locName } from '../data/site';

afterEach(cleanup);

// Real results files: every figure checked here is recomputed in the test from the same data the page loads.
// Tests run from web/, so results/ is one level up (a template URL here would be rewritten into an asset import by Vite).
const read = <T,>(f: string): T => JSON.parse(readFileSync(resolve(process.cwd(), '../results', f), 'utf8'));
const INDEX = read<{ runs: IndexRun[] }>('index.json').runs;
const NODES = read<NodesFile>('nodes_2025_2h.json');
const LOCS = read<LocationsFile>('locations.json');
// The outline is not under test; a small square keeps the test independent of the generated texas.json.
const GEO: TexasGeo = {
  source: 'test',
  state: { type: 'Feature', properties: { name: 'Texas' }, geometry: { type: 'Polygon', coordinates: [[[-106, 36], [-94, 36], [-94, 26], [-106, 26], [-106, 36]]] } },
  counties: { type: 'FeatureCollection', features: [] },
};
const { year, duration_h: dur, deg_cost_per_mwh: deg } = NODES.meta;
const run = (loc: string, h = dur) => INDEX.find((r) => r.location === loc && r.year === year && r.duration_h === h && r.deg_cost_per_mwh === deg)!;

const view = (index = INDEX) => render(<HomeView index={index} nodes={NODES} locs={LOCS} geo={GEO} />);

describe('Home shows the loaded numbers', () => {
  it('hero subhead compares West with Houston and the best node with its hub, from the data', () => {
    view();
    const p = Math.round((run('HB_WEST').revenue_per_kw_year / run('HB_HOUSTON').revenue_per_kw_year - 1) * 100);
    const top = NODES.nodes.find((n) => n.rank === 1)!;
    const ratio = (top.rev / NODES.hubs.find((h) => h.code === top.hub)!.rev).toFixed(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Where in Texas does a battery earn the most?');
    expect(screen.getByTestId('hero-sub').textContent).toBe(
      `Chargeline replays real ERCOT prices through a grid battery at every trading hub and ${NODES.nodes.length} nodes. `
      + `In ${year}, a battery at the ${locName('HB_WEST')} out-earned the ${locName('HB_HOUSTON')} by ${p}%, and the best node earned ${ratio}× its hub.`,
    );
  });

  it('eyebrow counts locations and spans the years in the results', () => {
    view();
    const ys = INDEX.map((r) => r.year);
    const hubs = new Set(INDEX.filter((r) => r.location.startsWith('HB_')).map((r) => r.location)).size;
    expect(screen.getByTestId('hero-eyebrow').textContent).toBe(`ERCOT prices · ${NODES.nodes.length + hubs} locations · ${Math.min(...ys)}–${Math.max(...ys)}`);
  });

  it('compares the top and bottom hubs when West no longer beats Houston', () => {
    const swapped = INDEX.map((r) => (r.location === 'HB_WEST' && r.year === year ? { ...r, revenue_per_kw_year: 1 } : r));
    view(swapped);
    const pf = (c: string) => swapped.find((r) => r.location === c && r.year === year && r.duration_h === dur && r.deg_cost_per_mwh === deg)!.revenue_per_kw_year;
    const ranked = ['HB_HOUSTON', 'HB_NORTH', 'HB_SOUTH', 'HB_WEST', 'HB_PAN'].sort((a, b) => pf(b) - pf(a));
    const [hi, lo] = [ranked[0], ranked.at(-1)!];
    expect(screen.getByTestId('hero-sub').textContent).toContain(
      `a battery at the ${locName(hi)} out-earned the ${locName(lo)} by ${Math.round((pf(hi) / pf(lo) - 1) * 100)}%`,
    );
  });

  it('three key numbers equal the data', () => {
    view();
    expect(screen.getByTestId('key-west').textContent).toBe(usd(run('HB_WEST').revenue_per_kw_year, 1));
    expect(screen.getByTestId('key-kept').textContent).toBe(pct(run('HB_HOUSTON').capture_rate));
    const top = NODES.nodes.find((n) => n.rank === 1)!;
    const hub = NODES.hubs.find((h) => h.code === top.hub)!;
    expect(screen.getByTestId('key-ratio').textContent).toBe(`${(top.rev / hub.rev).toFixed(1)}x`);
  });

  it('metric tabs switch the chip values to the matching field', () => {
    view();
    const chip1 = screen.getByTestId('chip-1');
    expect(chip1.textContent).toContain(usd(run('HB_WEST').revenue_per_kw_year, 1));
    fireEvent.click(screen.getByRole('button', { name: 'Capture rate' }));
    expect(screen.getByRole('button', { name: 'Capture rate' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('chip-1').textContent).toContain(pct(run('HB_WEST').capture_rate));
    const top = NODES.nodes.find((n) => n.rank === 1)!;
    expect(screen.getByTestId('chip-3').textContent).toContain(pct(top.capture));
    fireEvent.click(screen.getByRole('button', { name: 'Top-10-day share' }));
    expect(screen.getByTestId('chip-2').textContent).toContain(pct(run('HB_HOUSTON').top10_day_share));
  });

  it('labels the rank-1 node "location under review" when its geocode is manual_review', () => {
    const top = NODES.nodes.find((n) => n.rank === 1)!;
    fireEvent.click(view().getByRole('button', { name: 'Capture rate' }));
    if (top.geo === 'manual_review') expect(screen.getByTestId('chip-3').textContent).toContain('location under review');
  });

  it('says how many nodes are not on the map', () => {
    view();
    const placed = NODES.nodes.filter((n) => n.lat != null).length;
    expect(document.body.textContent).toContain(`${placed} of ${NODES.nodes.length} nodes have coordinates`);
    expect(document.body.textContent).toContain(`the other ${NODES.nodes.length - placed} are counted`);
  });
});

describe('Home has no live section', () => {
  it('shows no live chip, no hub tiles and no Today strip', () => {
    view();
    expect(screen.queryByTestId('live-chip')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Hub prices right now' })).toBeNull();
    expect(document.body.textContent).not.toContain('Live prices');
    expect(document.querySelector('a[href*="today"]')).toBeNull();
  });
});

describe('Home uses the shared vocabulary', () => {
  it('shows none of the retired labels', async () => {
    view();
    await new Promise((r) => setTimeout(r, 50));
    expect(retiredIn(document.body.textContent ?? '')).toEqual([]);
  });
});
