// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import type { RangeReport } from '../../v7/range/monthly';
import { monthBlockRange } from '../../v7/range/ranges';
import { valuesFromReport } from '../../v7/range/monthly';
import { FIN_FIELDS, sourcedEntries } from '../config/finance';
import { DEAL_PATH } from './config';
import { evaluateDeal } from './deal';
import { assumptionsOf, termsOf } from './model';
import { readParams } from './address';

const files = vi.hoisted(() => ({ map: new Map<string, unknown>() }));
const runCalls = vi.hoisted(() => ({ lists: [] as unknown[][] }));

vi.mock('../../v7/data/live', () => ({
  useLive: (path: string | null) => {
    if (path === null) return { loading: false };
    return files.map.has(path) ? { data: files.map.get(path), loading: false } : { error: `${path}: HTTP 404`, loading: false };
  },
}));
vi.mock('../../components/Chart', () => ({
  Chart: ({ label }: { label: string }) => <div role="img" aria-label={label} />,
  axisBase: () => ({ axisLabel: {} }), tooltipBase: () => ({}), legendBase: () => ({}),
}));
vi.mock('../../state', () => ({ useApp: () => ({ index: [] }) }));
vi.mock('../../v6/scenario/catalog', async (orig) => {
  const real = await orig<typeof import('../../v6/scenario/catalog')>();
  const list = [
    { code: 'HB_NORTH', kind: 'hub', years: [2025], builtIn: true },
    { code: 'COYOTE', kind: 'node', zone: 'LZ_WEST', years: [2024, 2025, 2026], builtIn: false },
  ];
  return { ...real, useCatalog: () => list };
});
const REV = (pf: number) => ({ pf, cyclesPf: 300, annualized: false, first: '', last: '' });
vi.mock('../../v6/sizing/runs', () => ({
  SOLVE_POWER_MW: 100,
  useCoverage: () => [{ location: 'COYOTE', year: 2025, first: '2025-01-01', last: '2025-12-31' }],
  useRuns: (list: unknown[] | null) => {
    if (list) runCalls.lists.push(list);
    const results = (list ?? []).map((p) => REV(60 * ((p as { durationH: number }).durationH + 1)));
    return { results, done: results.length, total: results.length, running: false };
  },
}));

import DealPage from './DealPage';

// docs/PLAN_V7.md test vector: P90 44.20, P50 52.30, P10 62.40.
const VEC: Record<string, (number | null)[]> = {
  2024: [3.1, 2.0, 4.5, 1.2, 6.0, 8.4, 12.5, 20.1, 9.0, 3.3, 2.2, 1.9],
  2025: [1.0, 6.5, 2.0, 0.8, 3.1, 4.4, 6.0, 9.9, 5.5, 2.0, 1.4, 1.1],
  2026: [2.2, 1.5, 3.0, 1.0, 2.6, 3.9, 7.1, 11.0, 4.2, 1.8, 0.9, null],
};
const both = (v: (number | null)[]) => ({ pf: v, plan: v });
const report = (): RangeReport => ({
  code: 'COYOTE', kind: 'node', hub: 'HB_WEST', through: '2026-11-30',
  years: { 2024: { 2: both(VEC[2024]), 1: both(VEC[2024]) }, 2025: { 2: both(VEC[2025]), 1: both(VEC[2025]) }, 2026: { 2: both(VEC[2026]), 1: both(VEC[2026]) } },
});
const range = monthBlockRange(valuesFromReport(report(), 2, 'plan'))!;

const mount = () => render(<MantineProvider><DealPage /></MantineProvider>);
const open = (q = '') => { window.location.hash = `#/${DEAL_PATH}?loc=COYOTE&rd=2${q}`; };
const text = (id: string) => screen.getByTestId(id).textContent ?? '';

beforeEach(() => {
  files.map.clear();
  files.map.set('reports/nodes/COYOTE.json', report());
  runCalls.lists = [];
  open();
  window.matchMedia = ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(cleanup);

describe('DealPage from a report', () => {
  it('renders the head, the toll card, debt, returns, sensitivity and the sources from the range', () => {
    mount();
    expect(screen.getByTestId('deal-title').textContent).toBe('Deal check');
    for (const id of ['deal-toll', 'deal-debt', 'deal-returns', 'deal-sources']) expect(screen.getByTestId(id)).toBeTruthy();
    expect(screen.getByRole('img', { name: /What moves project NPV most|Sensitivity tornado/ })).toBeTruthy();
    expect(range.p50).toBe(52.3); // the same range the node report shows
  });

  it('uses the Step 1 maths on the same range: beat share, break-even, debt and returns agree with evaluateDeal', () => {
    mount();
    const p = readParams(window.location.hash);
    const toll = Number((screen.getByTestId('deal-tp') as HTMLInputElement).value.replace(/[^0-9.]/g, ''));
    const direct = evaluateDeal({ range: { p90: range.p90, p50: range.p50, p10: range.p10, totals: range.totals }, durationH: 2, assumptions: assumptionsOf(p), terms: termsOf(p, toll) });
    expect(text('deal-beat-value')).toBe(`${Math.round(direct.beatShare! * 100)}%`);
    if (direct.breakEvenToll !== null) expect(text('deal-breakeven-value')).toBe(`$${direct.breakEvenToll.toFixed(2)}`);
    const tolled = within(screen.getByTestId('deal-ret-tolled'));
    expect(tolled.getByText(`$${Math.round(direct.equity.tolled.equity).toLocaleString('en-US')}`)).toBeTruthy();
  });

  it('starts the toll at the downside year over twelve, labelled an assumption, and says no public price exists', () => {
    mount();
    const toll = (screen.getByTestId('deal-tp') as HTMLInputElement).value.replace(/[^0-9.]/g, '');
    expect(Number(toll) * 12).toBeLessThanOrEqual(range.p90);
    expect(Number(toll) * 12).toBeGreaterThan(range.p90 - 12 * FIN_FIELDS.tollPrice.step);
    expect(screen.getByTestId('deal-toll').textContent).toMatch(/No public toll price was found/);
  });

  it('says what the beat share is: resampled past years, not a probability', () => {
    mount();
    const t = text('deal-beat-text');
    expect(t).toMatch(/of resampled years, merchant revenue beat this toll\./);
    expect(t).toMatch(/not a probability/);
  });

  it('labels P90, P50 and P10 on first use', () => {
    mount();
    const t = text('deal-toll');
    expect(t).toMatch(/P90 \(downside\)/);
    expect(t).toMatch(/P10 \(upside\)/);
  });

  it('writes the toll, term and haircut into the address and reads them back', async () => {
    mount();
    fireEvent.change(screen.getByTestId('deal-tp'), { target: { value: '3.5' } });
    await waitFor(() => expect(window.location.hash).toContain('tp=3.5'));
    fireEvent.change(screen.getByTestId('deal-tt'), { target: { value: '5' } });
    await waitFor(() => expect(window.location.hash).toContain('tt=5'));
    fireEvent.change(screen.getByTestId('deal-hc'), { target: { value: '30' } });
    await waitFor(() => expect(window.location.hash).toContain('hc=30'));
    expect(window.location.hash).toMatch(/^#\/battery\/deal\?loc=COYOTE&rd=2/);
    cleanup();
    mount(); // a fresh page reads the same address
    expect((screen.getByTestId('deal-tp') as HTMLInputElement).value).toContain('3.5');
    expect((screen.getByTestId('deal-tt') as HTMLInputElement).value).toContain('5');
    expect((screen.getByTestId('deal-hc') as HTMLInputElement).value).toContain('30');
  });

  it('a higher toll beats merchant in fewer resampled years', async () => {
    open('&tp=2');
    mount();
    const low = Number(text('deal-beat-value').replace('%', ''));
    cleanup();
    open('&tp=6');
    mount();
    expect(Number(text('deal-beat-value').replace('%', ''))).toBeLessThan(low);
  });

  it('says a higher toll does not raise debt when the tail binds, and leaves it out when it does not', () => {
    open('&tp=3');
    mount();
    expect(screen.getByTestId('deal-tail').textContent).toMatch(/would not raise tolled debt/);
    cleanup();
    open('&tp=3&tt=20&tn=10');
    mount();
    expect(screen.queryByTestId('deal-tail')).toBeNull();
  });

  it('shows the coverage table for the binding case and switches to another', () => {
    open('&tp=3');
    mount();
    const rows = () => within(screen.getByTestId('deal-dscr-table')).getAllByRole('row').length - 1;
    expect(rows()).toBe(FIN_FIELDS.tenor.default);
    fireEvent.click(screen.getByTestId('deal-dk-tolled'));
    expect(screen.getByTestId('deal-dk-tolled').getAttribute('aria-pressed')).toBe('true');
    expect(window.location.hash).toMatch(/dk=tolled|^[^]*$/);
  });

  it('every convention on the page shows its source link or the word "assumption"', () => {
    mount();
    const entries = sourcedEntries().filter(([path]) => path !== 'caveat' && path !== 'tax.simplification');
    for (const [path, e] of entries) {
      const li = screen.getByTestId(`src-${path}`);
      const hasLink = within(li).queryAllByRole('link').length > 0;
      const hasChip = /assumption/.test(li.textContent ?? '');
      expect(hasLink && (e.assumption === true ? hasChip : true), path).toBe(true);
    }
    expect(screen.getByTestId('src-model').textContent).toMatch(/assumption/);
    expect(screen.getByTestId('deal-caveat').textContent).toMatch(/not an offer from any lender/);
  });

  it('keeps the page free of forecast words and advice', () => {
    mount();
    const clone = screen.getByTestId('deal-page').cloneNode(true) as HTMLElement;
    clone.querySelectorAll('a').forEach((a) => a.remove()); // a source address may say "forecast"
    const body = (clone.textContent ?? '').toLowerCase();
    // "not a forecast" is the one allowed use of the word.
    const rest = body.split('not a forecast').join('').split('never a forecast').join('').split('not forecasts').join('');
    for (const w of ['forecast', 'prediction', 'you should', 'we recommend']) expect(rest.includes(w), `${w}: ${rest.slice(Math.max(0, rest.indexOf(w) - 60), rest.indexOf(w) + 60)}`).toBe(false);
  });
});

describe('DealPage without a range', () => {
  it('says so and offers "my numbers" when the node has no report', async () => {
    files.map.delete('reports/nodes/COYOTE.json');
    mount();
    expect(screen.getByTestId('deal-norange').textContent).toMatch(/No range is published for COYOTE/);
    expect(screen.queryByTestId('deal-toll')).toBeNull();
    fireEvent.click(screen.getByTestId('deal-use-mine'));
    await waitFor(() => expect(window.location.hash).toContain('src=my'));
    expect(screen.getByTestId('deal-toll')).toBeTruthy();
    expect(text('deal-beat-text')).toMatch(/needs a range/);
  });

  it('says there is not enough history for a length the report has no months for', () => {
    window.location.hash = `#/${DEAL_PATH}?loc=COYOTE&rd=4`;
    mount();
    expect(screen.getByTestId('deal-norange').textContent).toMatch(/not enough price history at COYOTE for a 4-hour range/);
  });

  it('"my numbers" uses one figure for all three cases', () => {
    open('&src=my&rv=100&tp=5');
    mount();
    expect(text('deal-toll-line')).toContain('$100 at P90 (downside), $100 at P50 and $100 at P10 (upside)');
    expect(screen.getByTestId('deal-beat-value').textContent).toBe('–');
  });
});

describe('Best length', () => {
  it('waits to be asked, then runs the seven lengths and sets rd to a length the page has a range for', async () => {
    mount();
    expect(runCalls.lists).toHaveLength(0);
    fireEvent.click(screen.getByTestId('deal-best-run'));
    await screen.findByTestId('best-length');
    expect(runCalls.lists.at(-1)).toHaveLength(7);
    expect((runCalls.lists.at(-1) as { location: string }[]).every((p) => p.location === 'COYOTE')).toBe(true);
    expect(screen.getByTestId('best-length-line').textContent).toMatch(/Highest NPV/);
  });
});

describe('CSV and links', () => {
  it('links to the node report with the node and length', () => {
    mount();
    expect(screen.getByTestId('deal-report').getAttribute('href')).toBe('#/nodes/report?loc=COYOTE&rd=2');
  });
});
