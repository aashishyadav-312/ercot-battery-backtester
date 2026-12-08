// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { PriceFile } from '../../custom/prices';
import { HomeView } from '../../pages/Home';
import { buildHome } from '../../data/home';
import { num, pct, usd } from '../../data/format';
import type { IndexRun, LocationsFile, NodesFile, Run, TexasGeo, Walkthrough } from '../../data/types';
import type { LiveLoad, LiveState } from '../../live/live';
import { parseForm } from '../../custom/params';
import { parseCompare, scenarioQuery } from '../scenario/scenario';
import { onSearchOpen } from '../search/events';
import { HERO_SEARCH_PLACEHOLDER } from './HeroSearch';
import { bestDayFor, figureLinks, hubRanking, rankingDurations, rankingYears, toolLinks, topNodes, TOUR_ANCHORS } from './model';
import { wantedSection, withoutSection } from './sectionJump';

const read = <T,>(f: string): T => JSON.parse(readFileSync(resolve(process.cwd(), '../results', f), 'utf8'));
const INDEX = read<{ runs: IndexRun[] }>('index.json').runs;
const NODES = read<NodesFile>('nodes_2025_2h.json');
const LOCS = read<LocationsFile>('locations.json');
const WALK = read<Walkthrough>('walkthrough.json');
const GEO: TexasGeo = {
  source: 'test',
  state: { type: 'Feature', properties: { name: 'Texas' }, geometry: { type: 'Polygon', coordinates: [[[-106, 36], [-94, 36], [-94, 26], [-106, 26], [-106, 36]]] } },
  counties: { type: 'FeatureCollection', features: [] },
};
const NONE: LiveLoad = { source: 'none', reason: 'offline' };
const STATE: LiveState = {
  version: 1, checkedAt: '2026-11-03T18:05:00.000Z', errors: [], hubs: ['HB_HOUSTON', 'HB_WEST'], nodes: [],
  today: { date: '2026-11-03', startUtc: '2026-11-03T06:00:00.000Z', hours: 24, rt: { HB_HOUSTON: [30.9, 31.4], HB_WEST: [25.1, 24.7] }, da: null },
  tomorrow: { date: '2026-11-04', startUtc: '2026-11-04T06:00:00.000Z', hours: 24, da: null, daFirstSeenAt: null },
};
const M = buildHome(INDEX, NODES);
const { year, duration_h: dur, deg_cost_per_mwh: deg } = NODES.meta;
const run = (loc: string, y = year, h = dur) => INDEX.find((r) => r.location === loc && r.year === y && r.duration_h === h && r.deg_cost_per_mwh === deg)!;

// A two-day hourly price file stands in for the Houston prices behind the Markets card.
const HOUR = 3_600_000;
const FILE: PriceFile = {
  header: {} as never,
  rt: { startMs: Date.UTC(2025, 0, 1, 6), stepMs: HOUR, price: Float64Array.from(Array.from({ length: 48 }, (_, i) => 10 + (i % 24))) },
  da: { startMs: Date.UTC(2025, 0, 1, 6), stepMs: HOUR, price: Float64Array.from(Array.from({ length: 48 }, () => 20)) },
};
vi.mock('../prices', () => ({ loadPrices: vi.fn(async () => FILE), listLocations: async () => [] }));
vi.mock('../../data/loader', async (orig) => ({
  ...(await orig<typeof import('../../data/loader')>()),
  loadRun: vi.fn(async (file: string) => read<Run>(file)),
  loadWalkthrough: vi.fn(async () => WALK),
}));

afterEach(cleanup);
beforeEach(() => { window.location.hash = '#/home'; });

const view = (index = INDEX, load: LiveLoad = NONE) => render(<HomeView index={index} nodes={NODES} locs={LOCS} geo={GEO} live={{ load, now: Date.now() }} />);
const q = (hash: string) => new URLSearchParams(hash.slice(hash.indexOf('?') + 1));

describe('the hero search box', () => {
  it('says what to search for and opens the global search', () => {
    const seen = vi.fn();
    const off = onSearchOpen(seen);
    view();
    const box = screen.getByRole('button', { name: HERO_SEARCH_PLACEHOLDER });
    expect(HERO_SEARCH_PLACEHOLDER).toBe('Search a county, city, node or lat, lon');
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
    expect(screen.getByRole('link', { name: 'Explore the Atlas' }).getAttribute('href')).toBe('#/atlas');
    expect(screen.getByRole('link', { name: 'Run your own battery' }).getAttribute('href')).toBe('#/studio');
  });
});

describe('the three figures are links to the tool that reproduces them', () => {
  it('West against Houston opens Studio at West with Houston in compare', () => {
    const href = figureLinks(M, INDEX).west!;
    expect(href.startsWith('#/studio?')).toBe(true);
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

  it('the best node opens that node on the Atlas', () => {
    const top = NODES.nodes.find((n) => n.rank === 1)!;
    expect(figureLinks(M, INDEX).best).toBe(`#/atlas?loc=${top.code}`);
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

describe('Pick a tool', () => {
  it('has four cards, each with one line, a chart and a link, and none of the old copy', async () => {
    view();
    const section = screen.getByRole('heading', { name: 'Four tools, one battery' }).closest('section')!;
    const cards = within(section).getAllByRole('listitem');
    expect(cards.map((c) => c.querySelector('h3')!.textContent)).toEqual(['Atlas', 'Studio', 'Day replay', 'Markets']);
    expect(document.body.textContent).not.toContain('Four ways in');
    const links = toolLinks(M, INDEX);
    expect(within(cards[0]).getByRole('link').getAttribute('href')).toBe(links.atlas);
    expect(within(cards[1]).getByRole('link').getAttribute('href')).toBe(links.studio);
    expect(within(cards[3]).getByRole('link').getAttribute('href')).toBe(links.markets);
    expect(cards[1].getAttribute('data-tour')).toBe('card-studio');
    expect(cards[2].getAttribute('data-tour')).toBe('card-day');
  });

  it('Atlas draws the five best nodes of the file, Studio the months, Day replay the best day, Markets the hour by month map', async () => {
    view();
    const atlas = screen.getByTestId('mini-atlas');
    const top = topNodes(NODES, 5);
    expect([...atlas.querySelectorAll('rect')].map((r) => r.getAttribute('data-code'))).toEqual(top.map((n) => n.code));
    expect(atlas.getAttribute('aria-label')).toContain(`${top[0].code} ${usd(top[0].rev, 1)}`);

    const studio = await screen.findByTestId('mini-studio');
    const months = read<Run>(run('HB_HOUSTON').file);
    expect(studio.querySelectorAll('rect').length).toBe(Object.keys(months.metrics.monthly_revenue_per_kw).length);

    const day = await screen.findByTestId('mini-day');
    const best = bestDayFor(WALK, M)!;
    expect(day.getAttribute('aria-label')).toContain(best.date);
    expect(day.querySelectorAll('rect[data-kind="discharge"]').length).toBe(best.net_mw.filter((v) => v > 0).length);
    expect(day.querySelectorAll('rect[data-kind="charge"]').length).toBe(best.net_mw.filter((v) => v < 0).length);

    await waitFor(() => expect(screen.getByTestId('mini-markets')).toBeTruthy());
    expect(screen.getByTestId('mini-markets').querySelectorAll('rect').length).toBeGreaterThan(0);
  });

  it('the Day replay card opens the best day of the scenario', async () => {
    view();
    await screen.findByTestId('mini-day');
    const best = bestDayFor(WALK, M)!;
    const card = screen.getByTestId('tool-day-replay');
    const p = q(within(card).getByRole('link').getAttribute('href')!);
    expect(within(card).getByRole('link').getAttribute('href')!.startsWith('#/studio/day?')).toBe(true);
    expect(p.get('date')).toBe(best.date);
    expect(p.get('loc')).toBe('HB_HOUSTON');
  });

  it('draws no day when the walkthrough was solved for a different scenario', () => {
    expect(bestDayFor({ ...WALK, meta: { ...WALK.meta, duration_h: dur + 1 } }, M)).toBeNull();
    expect(bestDayFor(null, M)).toBeNull();
  });
});

describe('Hub ranking', () => {
  it('starts on the page scenario and every row equals the hub run', () => {
    view();
    const rows = screen.getAllByTestId(/^hub-/);
    const order = rows.map((r) => r.getAttribute('data-testid')!.slice(4));
    const pfs = order.map((c) => run(c).revenue_per_kw_year);
    expect([...pfs].sort((a, b) => b - a)).toEqual(pfs);
    for (const r of rows) {
      const x = run(r.getAttribute('data-testid')!.slice(4));
      expect(within(r).getAllByRole('cell').map((c) => c.textContent)).toEqual([num(x.revenue_per_kw_year, 1), pct(x.capture_rate)]);
    }
  });

  it('year, length and plan switches re-rank from the runs', () => {
    view();
    const ranking = screen.getByTestId('ranking');
    const years = rankingYears(INDEX, dur, deg);
    expect(years).toContain(year);
    expect(years.length).toBeGreaterThan(1);
    const other = years.find((y) => y !== year)!;
    fireEvent.click(within(ranking).getByRole('button', { name: other === 2026 ? '2026 YTD' : String(other) }));
    const codes = screen.getAllByTestId(/^hub-/).map((r) => r.getAttribute('data-testid')!.slice(4));
    const expected = hubRanking(INDEX, other, dur, deg, 'pf', 85).map((r) => r.code);
    expect(codes).toEqual(expected);
    for (const h of rankingDurations(INDEX, other, deg)) if (h !== dur) {
      fireEvent.click(within(ranking).getByRole('button', { name: `${h} h` }));
      expect(screen.getByTestId('ranking-meta').textContent).toContain(`${h}-hour`);
      expect(screen.getAllByTestId(/^hub-/).map((r) => r.getAttribute('data-testid')!.slice(4))).toEqual(hubRanking(INDEX, other, h, deg, 'pf', 85).map((r) => r.code));
      break;
    }
    fireEvent.click(within(ranking).getByRole('button', { name: 'Day-ahead plan' }));
    expect(screen.getByTestId('ranking-meta').textContent).toContain('Day-ahead plan');
    const da = screen.getAllByTestId(/^hub-/).map((r) => r.getAttribute('data-testid')!.slice(4));
    expect(da).toEqual(hubRanking(INDEX, other, screen.getByTestId('ranking-meta').textContent!.includes('-hour') ? Number(/(\d+(?:\.\d+)?)-hour/.exec(screen.getByTestId('ranking-meta').textContent!)![1]) : dur, deg, 'da', 85).map((r) => r.code));
  });

  it('a row opens Studio at that hub with the same year, length and plan', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Day-ahead plan' }));
    const row = screen.getAllByTestId(/^hub-/)[1];
    const code = row.getAttribute('data-testid')!.slice(4);
    fireEvent.click(row.querySelector('td')!);
    const p = q(window.location.hash);
    expect(window.location.hash.startsWith('#/studio?')).toBe(true);
    expect(p.get('loc')).toBe(code);
    expect(p.get('strat')).toBe('da');
    expect(p.get('year')).toBe(String(year));
    expect(p.get('dur')).toBe(String(dur));
  });

  it('hub rows are ordered by the chosen plan', () => {
    const da = hubRanking(INDEX, year, dur, deg, 'da', 85).map((r) => r.da);
    expect([...da].sort((a, b) => (b ?? 0) - (a ?? 0))).toEqual(da);
  });
});

describe('what left Home', () => {
  it('has no "What a schedule keeps", "The gap that matters", "Longer earns more per kW" or "Four ways in"', () => {
    view();
    for (const gone of ['What a schedule keeps', 'The gap that matters', 'Longer earns more per kW', 'Four ways in']) expect(document.body.textContent).not.toContain(gone);
  });

  it('keeps the live strip, linked to Markets Today, and ends with the Book a call band', () => {
    view(INDEX, { source: 'worker', state: STATE });
    expect(screen.getByRole('heading', { name: 'Hub prices right now' })).toBeTruthy();
    expect(document.querySelector('a[href="#/markets/today"]')).toBeTruthy();
    const band = screen.getByTestId('book-band');
    expect(band.textContent).toContain('Working on a site in ERCOT? Talk it through.');
    expect(within(band).getByRole('link', { name: /Book a call/ }).getAttribute('target')).toBe('_blank');
    const page = band.parentElement!;
    expect(page.lastElementChild).toBe(band);
  });
});

describe('the tour targets exist on Home', () => {
  it('the search box and both cards are on the page; the tabs are in the header', async () => {
    view();
    for (const id of ['hero-search', 'card-studio', 'card-day']) expect(document.querySelector(`[data-tour="${id}"]`), id).toBeTruthy();
    expect(TOUR_ANCHORS.filter((a) => a.startsWith('tab-'))).toEqual(['tab-atlas', 'tab-markets']);
  });
});

describe('a Studio link can name a section', () => {
  it('reads and removes the at parameter', () => {
    expect(wantedSection('#/studio?loc=HB_WEST&at=plan')).toBe('plan');
    expect(wantedSection('#/studio?loc=HB_WEST&at=nonsense')).toBeNull();
    expect(wantedSection('#/studio')).toBeNull();
    expect(withoutSection('#/studio?loc=HB_WEST&at=plan')).toBe('#/studio?loc=HB_WEST');
    expect(withoutSection('#/studio?at=plan')).toBe('#/studio');
  });
});

describe('the site report next steps', () => {
  it('Prices here builds a Markets address at the node', async () => {
    const { pricesHere } = await import('../../v5/site/nextSteps');
    const p = q(pricesHere('ANSON1_ALL', { durationH: 2, year: 2025, mode: 'foresight' }));
    expect(pricesHere('ANSON1_ALL', { durationH: 2, year: 2025, mode: 'foresight' }).startsWith('#/markets?')).toBe(true);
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
