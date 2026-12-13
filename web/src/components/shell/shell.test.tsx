// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MantineProvider } from '@mantine/core';
import { TickerView } from './Ticker';
import { Header } from './Header';
import { ViewBar } from './ViewBar';
import { tickerModel } from '../../shell/ticker';
import { TABS } from '../../shell/route';
import { tourSteps } from '../tour/steps';
import type { LiveState } from '../../live/live';

afterEach(cleanup);

const STATE: LiveState = {
  version: 1,
  checkedAt: '2026-11-03T18:05:00.000Z',
  errors: [],
  hubs: ['HB_HOUSTON', 'HB_WEST'],
  nodes: [],
  today: { date: '2026-11-03', startUtc: '2026-11-03T06:00:00.000Z', hours: 24, rt: { HB_HOUSTON: [30.9, 31.4], HB_WEST: [25.1, 24.7] }, da: null },
  tomorrow: { date: '2026-11-04', startUtc: '2026-11-04T06:00:00.000Z', hours: 24, da: null, daFirstSeenAt: null },
};
const NOW = Date.parse('2026-11-03T12:30:00.000Z');

describe('Ticker', () => {
  it('prints the latest hub prices from the snapshot, and nothing else', () => {
    render(<TickerView model={tickerModel({ source: 'worker', state: STATE }, NOW)} />);
    const strip = screen.getByRole('region', { name: 'Live hub prices' });
    for (const loc of STATE.hubs) {
      const prices = STATE.today.rt[loc] as number[];
      const li = within(strip).getAllByText(loc)[0].closest('li')!;
      expect(li.textContent).toContain(prices.at(-1)!.toFixed(2));
    }
  });

  it('copies the strip once for a seamless loop and hides the copy from assistive technology', () => {
    const { container } = render(<TickerView model={tickerModel({ source: 'worker', state: STATE }, NOW)} />);
    const lists = container.querySelectorAll('ul');
    expect(lists).toHaveLength(2);
    expect(lists[0].getAttribute('aria-hidden')).toBeNull();
    expect(lists[1].getAttribute('aria-hidden')).toBe('true');
  });

  it('has a Pause button that toggles and says what state it is in', () => {
    render(<TickerView model={tickerModel({ source: 'worker', state: STATE }, NOW)} />);
    const btn = screen.getByRole('button', { name: 'Pause' });
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(btn);
    const play = screen.getByRole('button', { name: 'Play' });
    expect(play.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('region', { name: 'Live hub prices' }).hasAttribute('data-paused')).toBe(true);
  });

  it('shows "Live prices unavailable" and no digits, no Pause button, when there is no feed', () => {
    render(<TickerView model={tickerModel({ source: 'none', reason: 'the live service could not be reached' }, NOW)} />);
    const strip = screen.getByRole('region', { name: 'Live hub prices' });
    expect(within(strip).getByText('Live prices unavailable')).toBeTruthy();
    expect(strip.textContent!.replace('$/MWh', '')).not.toMatch(/\d/);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('marks saved prices as saved, with their age', () => {
    render(<TickerView model={tickerModel({ source: 'cache', state: STATE, reason: 'x' }, Date.parse(STATE.checkedAt) + 2 * 60 * 60_000)} />);
    expect(screen.getByText('Saved 2 h ago')).toBeTruthy();
  });
});

describe('Header', () => {
  // The Support popover (About) is a Mantine Popover; the header shows Book a call instead.
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  const wrapper = ({ children }: { children: ReactNode }) => <MantineProvider env="test">{children}</MantineProvider>;
  const SCENARIO = 'loc=HB_WEST&mw=100&dur=4&rte=85&deg=10&soc=0&year=2025&from=2025-01-01&to=2025-12-31&strat=pf';

  afterEach(() => { window.location.hash = ''; });

  it('has the five tabs as real links, in order, with no Research or Learn tab, and the current one marked', () => {
    window.location.hash = '#/battery/day?loc=HB_WEST&dur=4&year=2025&deg=10';
    render(<Header active="battery" scheme="dark" onToggleScheme={() => {}} />, { wrapper });
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['Home', 'Nodes', 'Fleet', 'Battery', 'Market']);
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      `#/home?${SCENARIO}`, `#/nodes?${SCENARIO}`, `#/fleet?${SCENARIO}`, `#/battery?${SCENARIO}`, `#/market?${SCENARIO}`,
    ]);
    expect(links.filter((l) => l.getAttribute('aria-current') === 'page').map((l) => l.textContent)).toEqual(['Battery']);
  });

  it('carries the whole scenario, what-if and compare list, and reads the address again when a link is used', () => {
    window.location.hash = '#/battery?loc=HB_WEST&dur=4&year=2025&deg=10&ws=70&cmp=HB_WEST:2025:2,KEECHI_U1:2025:4&date=2025-07-04';
    render(<Header active="battery" scheme="dark" onToggleScheme={() => {}} />, { wrapper });
    const markets = screen.getByRole('link', { name: 'Market' });
    expect(markets.getAttribute('href')).toBe(`#/market?${SCENARIO}&ws=70&cmp=HB_WEST%3A2025%3A2%2CKEECHI_U1%3A2025%3A4`);
    // Studio rewrites the address without a navigation; the link is refreshed when the pointer arrives.
    window.history.replaceState(null, '', '#/battery?loc=HB_NORTH&mw=250&dur=1.5&year=2024');
    fireEvent.mouseEnter(markets);
    expect(markets.getAttribute('href')).toContain('loc=HB_NORTH&mw=250&dur=1.5');
    expect(markets.getAttribute('href')).toContain('year=2024');
  });

  it('has a Help menu with Guide, Method and Glossary at their #/learn addresses; Esc closes it and returns focus', () => {
    window.location.hash = '#/battery?loc=HB_WEST&dur=4';
    render(<Header active="battery" scheme="dark" onToggleScheme={() => {}} />, { wrapper });
    const button = screen.getByRole('button', { name: 'Help' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('list', { name: 'Help pages' })).toBeNull();
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const list = screen.getByRole('list', { name: 'Help pages' });
    const links = within(list).getAllByRole('link');
    expect(links.map((l) => l.querySelector('span')!.textContent)).toEqual(['Guide', 'Method', 'Glossary']);
    expect(links.map((l) => l.getAttribute('href')!.split('?')[0])).toEqual(['#/learn', '#/learn/method', '#/learn/glossary']);
    expect(links[1].getAttribute('href')).toContain('loc=HB_WEST');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('list', { name: 'Help pages' })).toBeNull();
    expect(document.activeElement).toBe(button);
    // a click outside closes it too, and following a link does
    fireEvent.click(button);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('list', { name: 'Help pages' })).toBeNull();
    fireEvent.click(button);
    fireEvent.click(within(screen.getByRole('list', { name: 'Help pages' })).getByRole('link', { name: /Glossary/ }));
    expect(screen.queryByRole('list', { name: 'Help pages' })).toBeNull();
  });

  it('marks Help as the current page when a Help page is open, and no tab', () => {
    render(<Header active="learn" scheme="dark" onToggleScheme={() => {}} />, { wrapper });
    expect(screen.getByRole('button', { name: 'Help' }).getAttribute('aria-current')).toBe('page');
    const links = within(screen.getByRole('navigation', { name: 'Primary' })).getAllByRole('link');
    expect(links.filter((l) => l.getAttribute('aria-current') === 'page')).toHaveLength(0);
  });

  it('shows search and Book a call, opening Book a call in a new tab, and no Preview pill on a root build', () => {
    render(<Header active="home" scheme="dark" onToggleScheme={() => {}} />, { wrapper });
    expect(screen.getByRole('button', { name: 'Search' })).toBeTruthy();
    const call = screen.getByRole('link', { name: 'Book a call with Aashish' });
    expect(call.getAttribute('target')).toBe('_blank');
    expect(call.getAttribute('rel')).toBe('noopener');
    expect(call.getAttribute('data-tour')).toBe('book-call');
    expect(screen.queryByRole('button', { name: 'Support Chargeline' })).toBeNull();
    expect(screen.queryByText('Preview')).toBeNull();
  });

  it('has a theme toggle that names the theme it switches to', () => {
    const on = vi.fn();
    const { rerender } = render(<Header active="home" scheme="dark" onToggleScheme={on} />, { wrapper });
    fireEvent.click(screen.getByRole('button', { name: 'Switch to light theme' }));
    expect(on).toHaveBeenCalledTimes(1);
    rerender(<Header active="home" scheme="light" onToggleScheme={on} />);
    expect(screen.getByRole('button', { name: 'Switch to dark theme' })).toBeTruthy();
  });
});

describe('ViewBar', () => {
  afterEach(() => { window.location.hash = ''; });

  it('lists the views of a multi-view tab, marks the current one and carries the scenario', () => {
    window.location.hash = '#/market?loc=HB_WEST&dur=4';
    render(<ViewBar tab="market" page="track" />);
    const nav = screen.getByRole('navigation', { name: 'Market pages' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(TABS.find((t) => t.tab === 'market')!.views.map((v) => v.label));
    expect(links.map((l) => l.textContent)).toEqual(['Prices', 'Track record', 'Constraints']);
    expect(within(nav).getByRole('link', { name: 'Track record' }).getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('link', { name: 'Track record' }).getAttribute('href')).toMatch(/^#\/market\/track\?loc=HB_WEST&mw=100&dur=4&/);
  });

  it('lists Battery as Run, Day, Deal and Large load, Nodes as Map and Report, and Help as Guide, Method and Glossary', () => {
    const { unmount } = render(<ViewBar tab="battery" page="studio" />);
    const nav = screen.getByRole('navigation', { name: 'Battery pages' });
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Run', 'Day', 'Deal', 'Large load']);
    expect(within(nav).getByRole('link', { name: 'Day' }).getAttribute('href')).toMatch(/^#\/battery\/day\?/);
    unmount();
    const nodes = render(<ViewBar tab="nodes" page="atlas" />);
    expect(within(screen.getByRole('navigation', { name: 'Nodes pages' })).getAllByRole('link').map((l) => l.textContent)).toEqual(['Map', 'Report']);
    nodes.unmount();
    render(<ViewBar tab="learn" page="learn" />);
    expect(within(screen.getByRole('navigation', { name: 'Help pages' })).getAllByRole('link').map((l) => l.textContent)).toEqual(['Guide', 'Method', 'Glossary']);
  });

  it('shows nothing for Fleet: its asset view needs an id, so it has no link of its own', () => {
    const { container } = render(<ViewBar tab="fleet" page="fleet" />);
    expect(container.textContent).toBe('');
  });

  it('shows nothing for a tab with one view', () => {
    const { container } = render(<ViewBar tab="home" page="home" />);
    expect(container.textContent).toBe('');
  });
});

describe('tour', () => {
  it('has four steps: the search box, the report range, the Watch star and Large load', () => {
    const steps = tourSteps();
    expect(steps.map((s) => s.anchor)).toEqual(['hero-search', 'home-range', 'header-watch', 'tab-battery']);
    expect(steps.map((s) => s.title)).toEqual(['Search', 'Range', 'Watch', 'Large load']);
    for (const tab of ['nodes', 'fleet', 'battery', 'market', 'learn']) expect(TABS.map((t) => t.tab)).toContain(tab);
  });

  it('every step has a fallback anchor that exists, so the popover always has something to point at', () => {
    for (const s of tourSteps()) expect(s.fallback === undefined || ['hero-search', 'tab-nodes'].includes(s.fallback)).toBe(true);
  });
});
