import { FALLBACK_YEAR } from '../../v7/config/latestYear';
import { describe, expect, it } from 'vitest';
import { FORM_DEFAULTS, parseForm } from '../../custom/params';
import { parseCompare, scenarioHash, scenarioQuery } from './scenario';
import { scenarioSummary, yearChoices } from './ScenarioBar';

describe('scenarioQuery', () => {
  it('turns an old link with only the four selector values into the full scenario', () => {
    const q = new URLSearchParams(scenarioQuery('loc=HB_WEST&dur=4&year=2024&deg=5'));
    expect(Object.fromEntries(q)).toEqual({
      loc: 'HB_WEST', mw: '100', dur: '4', rte: '85', deg: '5', soc: '0', year: '2024', from: '2024-01-01', to: '2024-12-31', strat: 'pf',
    });
  });

  it('is the defaults for an empty address', () => {
    const form = parseForm(scenarioQuery(''), []);
    expect(form).toEqual(FORM_DEFAULTS);
  });

  it('is stable: reading its own output changes nothing', () => {
    const once = scenarioQuery('loc=KEECHI_U1&mw=250&dur=1.5&rte=90&deg=0&soc=20&from=2025-06-01&to=2025-08-31&strat=da&ws=70&wd=5&cmp=HB_WEST:2025:2');
    expect(scenarioQuery(once)).toBe(once);
    const q = new URLSearchParams(once);
    expect([q.get('ws'), q.get('wd'), q.get('cmp')]).toEqual(['70', '5', 'HB_WEST:2025:2']);
  });

  it('leaves out ws and wd when they are the base case, and drops pages parameters that are not part of the scenario', () => {
    const q = new URLSearchParams(scenarioQuery('loc=HB_WEST&ws=100&wd=0&date=2025-07-04&b=HB_NORTH&lat=31&lon=-97'));
    expect([...q.keys()]).not.toContain('ws');
    expect([...q.keys()]).not.toContain('wd');
    expect([...q.keys()]).not.toContain('date');
    expect([...q.keys()]).not.toContain('lat');
  });

  it('keeps a node that is not one of the built-in ten', () => {
    expect(new URLSearchParams(scenarioQuery('loc=KEECHI_U1')).get('loc')).toBe('KEECHI_U1');
  });

  it('builds a page address', () => {
    expect(scenarioHash('day', 'loc=HB_WEST&dur=4')).toMatch(/^#\/battery\/day\?loc=HB_WEST&mw=100&dur=4&/);
    expect(scenarioHash('prices', '')).toMatch(/^#\/market\?/);
  });
});

describe('cmp', () => {
  it('reads LOC:YEAR:DUR entries, at most three, and drops entries that do not read', () => {
    expect(parseCompare('HB_WEST:2025:2,KEECHI_U1:2025:4')).toEqual([
      { location: 'HB_WEST', year: 2025, durationH: 2 },
      { location: 'KEECHI_U1', year: 2025, durationH: 4 },
    ]);
    expect(parseCompare('A:2025:1,B:2025:2,C:2025:3,D:2025:4')).toHaveLength(3);
    expect(parseCompare('nonsense,HB_WEST:abc:2,HB_WEST:2025:0,:2025:2')).toEqual([]);
    expect(parseCompare(null)).toEqual([]);
  });
});

describe('ScenarioBar text', () => {
  it('reads like "HB_WEST · 2026 · 100 MW / 2 h · 85% · $10/MWh"', () => {
    expect(scenarioSummary({ ...FORM_DEFAULTS, location: 'HB_WEST' })).toBe(`HB_WEST · ${FALLBACK_YEAR} · 100 MW / 2 h · 85% · $10/MWh`);
  });
  it('shows the dates of a part year', () => {
    expect(scenarioSummary({ ...FORM_DEFAULTS, startDate: '2025-06-01', endDate: '2025-08-31' })).toContain('2025-06-01 to 2025-08-31');
  });
  it('says a whole year is year to date when its prices stop early', () => {
    const f = { ...FORM_DEFAULTS, startDate: '2026-01-01', endDate: '2026-12-31' };
    expect(scenarioSummary(f, '2026-12-05')).toContain('2026 YTD, to 2026-12-05');
    expect(scenarioSummary(f, '2026-12-31')).toContain(' · 2026 · ');
    expect(scenarioSummary(f)).toContain(' · 2026 · ');
  });
  it('offers the years a place has, newest first, and always the current one', () => {
    expect(yearChoices([2024, 2025], 2025)).toEqual([2025, 2024]);
    expect(yearChoices(undefined, 2025)).toEqual([2025]);
    expect(yearChoices([2025], 2023)).toEqual([2025, 2023]);
  });
});
