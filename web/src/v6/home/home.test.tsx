// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { HomeView } from '../../pages/Home';
import { buildHome } from '../../data/home';
import { pct, usd } from '../../data/format';
import type { IndexRun, LocationsFile, NodesFile, TexasGeo } from '../../data/types';
import { parseForm } from '../../custom/params';
import { parseCompare, scenarioQuery } from '../scenario/scenario';
import { onSearchOpen } from '../search/events';
import { HERO_SEARCH_PLACEHOLDER } from './HeroSearch';
import { figureLinks, TOUR_ANCHORS } from './model';
import { fallbackRows, parseTop, sparkFromReport, sparkPoints, TOP_COUNT } from '../../v7/home/topNodes';
import { topLabel, percentiles } from '../../v7/nodes/rank';
import { wantedSection, withoutSection } from './sectionJump';

const read = <T,>(f: string): T => JSON.parse(readFileSync(resolve(process.cwd(), '../results', f), 'utf8'));
const INDEX = read<{ runs: IndexRun[] }>('index.json').runs;
const NODES = read<NodesFile>('nodes_2025_2h.json');
const LOCS = read<LocationsFile>('locations.json');
const GEO: TexasGeo = {
  source: 'test',
  state: { type: 'Feature', properties: { name: 'Texas' }, geometry: { type: 'Polygon', coordinates: [[[-106, 36], [-94, 36], [-94, 26], [-106, 26], [-106, 36]]] } },
  counties: { type: 'FeatureCollection', features: [] },
};
const M = buildHome(INDEX, NODES);
const { year, duration_h: dur, deg_cost_per_mwh: deg } = NODES.meta;
const run = (loc: string, y = year, h = dur) => INDEX.find((r) => r.location === loc && r.year === y && r.duration_h === h && r.deg_cost_per_mwh === deg)!;

// Top nodes: the report files are not published in unit tests, so the list reads /data/ through this mock (undefined data = not published).
const live = vi.hoisted(() => ({ files: new Map<string, unknown>(), asked: [] as string[] }));
vi.mock('../../v7/data/live', async (orig) => ({
  ...(await orig<typeof import('../../v7/data/live')>()),
  useLive: (path: string | null) => (path === null ? { loading: false } : (live.asked.push(path), live.files.has(path)) ? { data: live.files.get(path), loading: false } : { error: 'HTTP 404', loading: false }),
  useMeta: () => ({ generated: '2026-12-10', through: { prices: '2026-12-05', nodeRuns: '2026-12-05' } }),
}));

afterEach(cleanup);
beforeEach(() => { window.location.hash = '#/home'; live.files.clear(); live.asked.length = 0; });

const view = (index = INDEX) => render(<HomeView index={index} nodes={NODES} locs={LOCS} geo={GEO} />);
const q = (hash: string) => new URLSearchParams(hash.slice(hash.indexOf('?') + 1));

describe('the hero search box', () => {
  it('says what to search for and opens the global search', () => {
    const seen = vi.fn();
    const off = onSearchOpen(seen);
    view();
    const box = screen.getByRole('button', { name: HERO_SEARCH_PLACEHOLDER });
    expect(HERO_SEARCH_PLACEHOLDER).toBe('Type a node, county or city');
    expect(box.textContent).toContain(HERO_SEARCH_PLACEHOLDER);
    expect(box.closest('[data-tour="hero-search"]')).toBeTruthy();
    fireEvent.click(box);
    expect(seen).toHaveBeenCalledTimes(1);
    off();
  });

  it('still has the headline, the map and the two buttons', () => {
    view();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Where in Texas does a battery earn the most?');
    expect(screen.getByTestId('chip-3')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Explore nodes' }).getAttribute('href')).toBe('#/nodes');
    expect(screen.getByRole('link', { name: 'Run your own battery' }).getAttribute('href')).toBe('#/battery');
  });
});

describe('the three figures are links to the tool that reproduces them', () => {
  it('West against Houston opens Studio at West with Houston in compare', () => {
    const href = figureLinks(M, INDEX).west!;
    expect(href.startsWith('#/battery?')).toBe(true);
    const p = q(href);
    expect(p.get('loc')).toBe('HB_WEST');
    expect(p.get('dur')).toBe(String(dur));
    expect(p.get('deg')).toBe(String(deg));
    expect(p.get('year')).toBe(String(year));
    expect(parseCompare(p.get('cmp'))).toEqual([{ location: 'HB_HOUSTON', year, durationH: dur }]);
    // the scenario is the whole run, so the revenue in Studio is the figure on Home
    expect(p.get('from')).toBe(run('HB_WEST').first_day);
    expect(p.get('to')).toBe(run('HB_WEST').last_day);
  });

  it('the share kept opens Studio at Houston, at Plan vs perfect, on the day-ahead plan', () => {
    const p = q(figureLinks(M, INDEX).kept!);
    expect(p.get('loc')).toBe('HB_HOUSTON');
    expect(p.get('at')).toBe('plan');
    expect(p.get('strat')).toBe('da');
  });

  it('the best node opens its report, at this battery length', () => {
    const top = NODES.nodes.find((n) => n.rank === 1)!;
    expect(figureLinks(M, INDEX).best).toBe(`#/nodes/report?loc=${top.code}&rd=${dur}`);
  });

  it('are the hrefs of the three figures on the page, and the numbers beside them did not change', () => {
    view();
    const links = figureLinks(M, INDEX);
    expect(screen.getByTestId('key-west-link').getAttribute('href')).toBe(links.west);
    expect(screen.getByTestId('key-kept-link').getAttribute('href')).toBe(links.kept);
    expect(screen.getByTestId('key-ratio-link').getAttribute('href')).toBe(links.best);
    expect(screen.getByTestId('key-west').textContent).toBe(usd(run('HB_WEST').revenue_per_kw_year, 1));
    expect(screen.getByTestId('key-kept').textContent).toBe(pct(run('HB_HOUSTON').capture_rate));
  });

  it('an address from a figure reads back as the same battery', () => {
    const p = q(figureLinks(M, INDEX).west!);
    const form = parseForm(scenarioQuery(p.toString()), []);
    expect(form).toMatchObject({ location: 'HB_WEST', durationH: dur, degCost: deg, rtePct: Math.round(NODES.meta.rte * 100) });
  });
});

describe('Top nodes now', () => {
  const rows = () => screen.getAllByTestId('top-row');
  const TOP = [...NODES.nodes].sort((a, b) => b.da_rev - a.da_rev).slice(0, TOP_COUNT);

  it('lists the first ten of reports/top.json, each row a link to its report, with the P50 and the rank from the file', () => {
    const list = TOP.map((n, i) => ({ code: n.code, hub: n.hub, county: n.county ?? 'Ector', p50: 70 - i, pct: 99 - i }));
    live.files.set('reports/top.json', [...list, { code: 'EXTRA_ELEVENTH', hub: 'HB_WEST', county: 'Pecos', p50: 1, pct: 50 }]);
    view();
    expect(rows()).toHaveLength(TOP_COUNT);
    expect(rows().map((r) => r.querySelector('a')!.textContent)).toEqual(list.map((x) => x.code));
    expect(rows()[0].querySelector('a')!.getAttribute('href')).toBe(`#/nodes/report?loc=${list[0].code}&rd=2`);
    expect(within(rows()[0]).getByTestId('top-value').textContent).toBe(usd(70, 1));
    expect(rows()[0].textContent).toContain(topLabel(99));
    expect(rows()[3].textContent).toContain(topLabel(96));
    expect(screen.getByText(/Ranked by P50 range/)).toBeTruthy();
    expect(screen.getByText(/Data through Dec 5, 2026/)).toBeTruthy();
    // the tour's second step points here
    expect(document.querySelector('[data-tour="home-range"]')!.contains(rows()[0])).toBe(true);
  });

  it('draws a sparkline from each report file: the last 12 monthly premiums', () => {
    const code = TOP[0].code;
    live.files.set('reports/top.json', [{ code, hub: 'HB_WEST', county: 'Ector', p50: 70, pct: 99 }]);
    const premium = Array.from({ length: 20 }, (_, i) => [`2025-${String((i % 12) + 1).padStart(2, '0')}`, i - 5]);
    live.files.set(`reports/nodes/${code}.json`, { code, premium: { '2': premium } });
    view();
    const svg = rows()[0].querySelector('svg')!;
    expect(svg.getAttribute('aria-label')).toContain('12 months');
    expect(svg.querySelector('polyline')!.getAttribute('points')!.split(' ')).toHaveLength(12);
    expect(sparkFromReport({ premium: { '2': premium } })).toEqual(premium.slice(-12).map((p) => p[1]));
    expect(sparkFromReport({ premium: { '1': premium } })).toBeNull();
    expect(sparkFromReport(null)).toBeNull();
  });

  it('until the reports are published it lists the year to date from the file Home holds, and says so', () => {
    view();
    expect(rows()).toHaveLength(TOP_COUNT);
    expect(rows().map((r) => r.querySelector('a')!.textContent)).toEqual(TOP.map((n) => n.code));
    expect(within(rows()[0]).getByTestId('top-value').textContent).toBe(usd(TOP[0].da_rev, 1));
    expect(screen.getByText(/The P50 range is not published yet/)).toBeTruthy();
    const pct = percentiles(NODES.nodes);
    expect(rows()[0].textContent).toContain(topLabel(pct.get(TOP[0].code)));
  });

  it('reads only the list when it has what it needs, and one small report file per row only for the sparklines', () => {
    view();
    expect([...new Set(live.asked)]).toEqual(['reports/top.json']); // the fallback rows carry their own sparkline: no other file
    cleanup();
    live.asked.length = 0;
    live.files.set('reports/top.json', TOP.map((n) => ({ code: n.code, hub: n.hub, county: null, p50: 50, pct: 90 })));
    view();
    expect([...new Set(live.asked)].sort()).toEqual(['reports/top.json', ...TOP.map((n) => `reports/nodes/${n.code}.json`)].sort());
    expect(live.asked.some((p) => p.startsWith('runs/'))).toBe(false); // no run file: Home draws the one file it was given
  });

  it('parses only usable rows, and the fallback premium is node minus hub by month', () => {
    expect(parseTop(null)).toEqual([]);
    expect(parseTop([{ code: 'A', p50: 'x' }, { code: 'B', p50: 5, pct: 90 }, 7, null])).toEqual([{ code: 'B', hub: null, county: null, value: 5, percentile: 90, spark: null }]);
    const first = fallbackRows(NODES, 1)[0];
    const n = NODES.nodes.find((x) => x.code === first.code)!;
    const hub = NODES.hubs.find((h) => h.code === n.hub)!;
    expect(first.spark).toEqual(n.monthly.map((v, m) => v - hub.monthly[m]));
  });

  it('a sparkline puts zero on a dashed line and scales to both signs', () => {
    const { points, zeroY } = sparkPoints([-2, 0, 4], 100, 40, 4);
    const ys = points.split(' ').map((p) => Number(p.split(',')[1]));
    expect(ys[1]).toBeCloseTo(zeroY, 1);
    expect(ys[0]).toBeGreaterThan(ys[2]); // negative is lower on the page
  });
});

describe('what left Home', () => {
  it('has no "What a schedule keeps", "The gap that matters", "Longer earns more per kW" or "Four ways in"', () => {
    view();
    for (const gone of ['What a schedule keeps', 'The gap that matters', 'Longer earns more per kW', 'Four ways in', 'Four tools, one battery', 'Which hub earned the most']) expect(document.body.textContent).not.toContain(gone);
    expect(screen.queryByRole('heading', { name: 'Hubs' })).toBeNull();
  });

  it('has no live strip (the header ticker is the one live element) and ends with the Book a call band', () => {
    view();
    expect(screen.queryByRole('heading', { name: 'Hub prices right now' })).toBeNull();
    expect(document.querySelector('a[href*="today"]')).toBeNull();
    const band = screen.getByTestId('book-band');
    expect(band.textContent).toContain('Working on a site in ERCOT? Talk it through.');
    expect(within(band).getByRole('link', { name: /Book a call/ }).getAttribute('target')).toBe('_blank');
    const page = band.parentElement!;
    expect(page.lastElementChild).toBe(band);
  });
});

describe('the tour targets exist on Home', () => {
  it('the search box and the top nodes list are on the page; the tabs are in the header', async () => {
    view();
    expect(document.querySelector('[data-tour="hero-search"]')).toBeTruthy();
    expect(document.querySelector('[data-tour="home-range"]')).toBeTruthy();
    expect(TOUR_ANCHORS).toEqual(['hero-search', 'home-range', 'tab-nodes']);
    expect(TOUR_ANCHORS.filter((a) => a.startsWith('tab-'))).toEqual(['tab-nodes']);
  });
});

describe('a Studio link can name a section', () => {
  it('reads and removes the at parameter', () => {
    expect(wantedSection('#/battery?loc=HB_WEST&at=plan')).toBe('plan');
    expect(wantedSection('#/battery?loc=HB_WEST&at=nonsense')).toBeNull();
    expect(wantedSection('#/battery')).toBeNull();
    expect(withoutSection('#/battery?loc=HB_WEST&at=plan')).toBe('#/battery?loc=HB_WEST');
    expect(withoutSection('#/battery?at=plan')).toBe('#/battery');
  });
});

describe('the site report next steps', () => {
  it('Prices here builds a Markets address at the node', async () => {
    const { pricesHere } = await import('../../v5/site/nextSteps');
    const p = q(pricesHere('ANSON1_ALL', { durationH: 2, year: 2025, mode: 'foresight' }));
    expect(pricesHere('ANSON1_ALL', { durationH: 2, year: 2025, mode: 'foresight' }).startsWith('#/market?')).toBe(true);
    expect(p.get('loc')).toBe('ANSON1_ALL');
    expect(p.get('year')).toBe('2025');
    expect(p.get('strat')).toBe('pf');
  });
});

describe('every footer link goes somewhere that exists', () => {
  it('hash links resolve to a routed page, the rest are mail, web or the booking page', async () => {
    const { Footer } = await import('../../components/shell/Footer');
    const { PAGES, resolveHash } = await import('../../shell/route');
    render(<Footer index={INDEX} sel={{ location: 'HB_HOUSTON', duration: 2, year: 2025, deg: 10 }} />);
    const links = [...document.querySelectorAll('footer a')] as HTMLAnchorElement[];
    expect(links.length).toBeGreaterThanOrEqual(4);
    for (const a of links) {
      const href = a.getAttribute('href')!;
      expect(href, a.textContent ?? '').toBeTruthy();
      if (href.startsWith('#/')) expect(PAGES).toContain(resolveHash(href).page);
      else expect(href).toMatch(/^(https:\/\/|mailto:)/);
    }
    expect(links.map((a) => a.textContent)).toContain('Book a call');
    // the "Take the tour" control is a button, not a link
    expect(screen.getByRole('button', { name: 'Take the tour' })).toBeTruthy();
  });
});
