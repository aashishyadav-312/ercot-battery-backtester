import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PriceIndex } from '../../data/loader';
import type { IndexRun, Run } from '../../data/types';
import { FORM_DEFAULTS, parseForm, type Coverage } from '../../custom/params';
import type { NodesIndex } from '../prices';
import { SECTIONS, buildCoverage, calendarCells, dayHref, headline, isPartYear, studioQuery, yearsOf } from './model';

const RESULTS = resolve(process.cwd(), '../results');
const read = <T,>(f: string): T => JSON.parse(readFileSync(resolve(RESULTS, f), 'utf8'));
const INDEX = read<{ runs: IndexRun[] }>('index.json').runs;
const BUILTIN = read<PriceIndex>('prices/index.json');

const NODES: NodesIndex = {
  format: 'EBP1', generated: '2026-12-01',
  years: {
    '2025': { through: '2025-12-31', count: 2, bytes: 1, locations: [{ code: 'HB_WEST', kind: 'hub', zone: null, bytes: 1 }, { code: 'KEECHI_U1', kind: 'node', zone: 'LZ_SOUTH', bytes: 1 }] },
    '2026': { through: '2026-10-24', count: 1, bytes: 1, locations: [{ code: 'KEECHI_U1', kind: 'node', zone: 'LZ_SOUTH', bytes: 1 }] },
  },
};

describe('coverage', () => {
  it('is the built-in files alone when there is no nodes index', () => {
    const c = buildCoverage(BUILTIN, null);
    expect(c).toHaveLength(BUILTIN.files.length);
    expect(yearsOf('KEECHI_U1', c)).toEqual([]);
  });

  it('adds each node year from January 1 to that year\'s end, and keeps the built-in entry when both exist', () => {
    const c = buildCoverage(BUILTIN, NODES);
    expect(c.filter((x) => x.location === 'HB_WEST' && x.year === 2025)).toEqual([
      { location: 'HB_WEST', year: 2025, first: BUILTIN.files.find((f) => f.location === 'HB_WEST' && f.year === 2025)!.rt_first_day, last: BUILTIN.files.find((f) => f.location === 'HB_WEST' && f.year === 2025)!.rt_last_day },
    ]);
    expect(c.filter((x) => x.location === 'KEECHI_U1')).toEqual([
      { location: 'KEECHI_U1', year: 2025, first: '2025-01-01', last: '2025-12-31' },
      { location: 'KEECHI_U1', year: 2026, first: '2026-01-01', last: '2026-10-24' },
    ]);
    expect(yearsOf('KEECHI_U1', c)).toEqual([2025, 2026]);
  });

  it('takes the node files\' days for a built-in year to date that they carry further (V7 monthly refresh)', () => {
    const builtIn = BUILTIN.files.find((f) => f.location === 'HB_WEST' && f.year === 2026)!;
    const later: NodesIndex = { ...NODES, years: { ...NODES.years, '2026': { through: '2026-12-10', count: 1, bytes: 1, locations: [{ code: 'HB_WEST', kind: 'hub', zone: null, bytes: 1 }] } } };
    expect(buildCoverage(BUILTIN, later).find((x) => x.location === 'HB_WEST' && x.year === 2026)).toEqual({ location: 'HB_WEST', year: 2026, first: '2026-01-01', last: '2026-12-10' });
    const same: NodesIndex = { ...later, years: { ...later.years, '2026': { ...later.years['2026'], through: builtIn.rt_last_day } } };
    expect(buildCoverage(BUILTIN, same).find((x) => x.location === 'HB_WEST' && x.year === 2026)!.last).toBe(builtIn.rt_last_day);
  });
});

describe('year to date', () => {
  const cov: Coverage[] = [
    { location: 'A_RN', year: 2025, first: '2025-01-01', last: '2025-12-31' },
    { location: 'A_RN', year: 2026, first: '2026-01-01', last: '2026-12-05' },
  ];
  it('marks a year whose prices stop before December 31', () => {
    expect(isPartYear('A_RN', 2026, cov)).toBe(true);
    expect(isPartYear('A_RN', 2025, cov)).toBe(false);
    expect(isPartYear('B_RN', 2026, cov)).toBe(false);
  });
});

describe('the address', () => {
  const form = { ...FORM_DEFAULTS, location: 'KEECHI_U1', durationH: 1.5, degCost: 3, startDate: '2025-01-01', endDate: '2025-12-31' };

  it('holds the whole scenario and reads back to the same inputs', () => {
    const cov = buildCoverage(BUILTIN, NODES);
    const q = new URLSearchParams(studioQuery(form, ''));
    for (const k of ['loc', 'year', 'from', 'to', 'mw', 'dur', 'rte', 'deg', 'soc', 'strat']) expect(q.has(k), k).toBe(true);
    expect(parseForm(q.toString(), cov)).toEqual(form);
  });

  it('keeps what-if, compare and other parameters of the address it replaces', () => {
    const q = new URLSearchParams(studioQuery(form, 'ws=70&wd=5&cmp=HB_WEST:2025:2&date=2025-07-04&loc=HB_NORTH'));
    expect(q.get('ws')).toBe('70');
    expect(q.get('wd')).toBe('5');
    expect(q.get('cmp')).toBe('HB_WEST:2025:2');
    expect(q.get('date')).toBe('2025-07-04');
    expect(q.get('loc')).toBe('KEECHI_U1');
  });

  it('a day link carries the scenario and the date', () => {
    const h = dayHref(form, 'ws=70', '2025-07-14');
    expect(h.startsWith('#/battery/day?')).toBe(true);
    const q = new URLSearchParams(h.split('?')[1]);
    expect(q.get('date')).toBe('2025-07-14');
    expect(q.get('loc')).toBe('KEECHI_U1');
    expect(q.get('ws')).toBe('70');
  });

  it('lists the six sections in order', () => {
    expect(SECTIONS.map((s) => s.label)).toEqual(['Summary', 'Months', 'Days', 'Operation', 'Plan vs perfect', 'Stack']);
  });
});

describe('calendar and headline', () => {
  const run = read<Run>(INDEX.find((r) => r.location === 'HB_HOUSTON' && r.year === 2025 && r.duration_h === 2 && r.deg_cost_per_mwh === 10)!.file);

  it('one cell per day, Monday on the first row, revenue per kW from the run', () => {
    const cells = calendarCells(run);
    expect(cells).toHaveLength(run.daily.date.length);
    const jan1 = cells[0]; // 2025-01-01 was a Wednesday
    expect(jan1).toMatchObject({ date: '2025-01-01', week: 0, weekday: 2 });
    expect(cells.find((c) => c.date === '2025-01-06')).toMatchObject({ week: 1, weekday: 0 });
    const i = run.daily.date.indexOf('2025-07-04');
    expect(cells[i].value).toBeCloseTo(run.daily.revenue[i] / (run.meta.power_mw * 1000), 10);
    expect(Math.max(...cells.map((c) => c.week))).toBe(52);
  });

  it('the headline is the sentence the Research Revenue page built', () => {
    const h = headline(run, FORM_DEFAULTS)!;
    expect(h.plain).toMatch(/was the best month|Ten days earned|Revenue was spread out/);
  });
});
