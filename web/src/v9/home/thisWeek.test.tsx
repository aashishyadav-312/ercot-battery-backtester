// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { itemText, thisWeek } from './thisWeek';
import { ThisWeek } from './ThisWeek';

const live = vi.hoisted(() => ({ files: new Map<string, unknown>() }));
vi.mock('../../v7/data/live', () => ({
  useLive: (path: string | null) => (path !== null && live.files.has(path) ? { data: live.files.get(path), loading: false } : { error: 'HTTP 404', loading: false }),
}));
afterEach(() => { cleanup(); live.files.clear(); });

const DIGEST = {
  week: { from: '2026-12-01', to: '2026-12-07' },
  brief: {
    movers: [{ code: 'COYOTE_ESS1', change: 4.2 }, { code: 'OTHER', change: -9 }],
    queue: [{ name: 'Pecos Sun BESS', mw: 200.4, county: 'Pecos' }, 'A second one'],
    fleet: ['Connolly BESS leads at $9.50/kW'],
  },
};

describe('the lines of the digest', () => {
  it('gives movers, queue and fleet in that order, with the week', () => {
    const w = thisWeek(DIGEST);
    expect(w.week).toBe('Dec 1 to Dec 7');
    expect(w.lines.map((l) => l.key)).toEqual(['movers', 'queue', 'fleet']);
    expect(w.lines[0].text).toBe('COYOTE_ESS1: its 2 h daily spread is up $4.20 per MWh on the four weeks before.');
    expect(w.lines[1].text).toBe('Pecos Sun BESS, 200 MW, Pecos, and 1 more.');
    expect(w.lines[2].text).toBe('Top earner last month: Connolly BESS leads at $9.50/kW.');
  });

  it('says down for a fall, and drops a part that is missing or empty instead of failing', () => {
    expect(thisWeek({ brief: { movers: [{ code: 'X', change: -2.5 }] } }).lines[0].text).toContain('down $2.50');
    expect(thisWeek({ brief: { movers: [], queue: [], fleet: [] } }).lines).toEqual([]);
    expect(thisWeek({ brief: { movers: [{ code: 'X', change: 0 }] } }).lines).toEqual([]);
    for (const bad of [null, undefined, 7, 'x', [], { brief: 3 }, { brief: { movers: 'x', queue: [null, 4] } }]) expect(thisWeek(bad).lines).toEqual([]);
    expect(thisWeek({}).week).toBeNull();
  });

  it('falls back to the latest fleet month when the brief has no fleet part', () => {
    expect(thisWeek({ fleetLatest: { top: [{ name: 'Connolly BESS', mw: 100 }] } }).lines[0].text).toBe('Top earner last month: Connolly BESS, 100 MW.');
  });

  it('reads an item as a string, a text, or a name with its size and county', () => {
    expect(itemText('a b')).toBe('a b');
    expect(itemText({ text: 'hello' })).toBe('hello');
    expect(itemText({ code: 'ABC' })).toBe('ABC');
    expect(itemText({ mw: 5 })).toBeNull();
    expect(itemText(3)).toBeNull();
  });
});

describe('This week on Home', () => {
  it('renders each line as a link to the watchlist, plus a link to watch your own', () => {
    live.files.set('digest/latest.json', DIGEST);
    render(<ThisWeek />);
    const sec = screen.getByTestId('this-week');
    expect(sec.textContent).toContain('Dec 1 to Dec 7');
    for (const k of ['movers', 'queue', 'fleet']) expect(screen.getByTestId(`week-${k}`).getAttribute('href')).toBe('#/watch');
    expect(screen.getByRole('link', { name: /Watch your own nodes and batteries/ }).getAttribute('href')).toBe('#/watch');
  });

  it('renders nothing until the digest exists (404) or when it has nothing to say', () => {
    const { container } = render(<ThisWeek />);
    expect(container.innerHTML).toBe('');
    live.files.set('digest/latest.json', { brief: {} });
    cleanup();
    expect(render(<ThisWeek />).container.innerHTML).toBe('');
  });
});
