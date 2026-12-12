import { afterEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_YEAR, latestYear, latestYearOf, onLatestYear, resetLatestYearForTests, setLatestYear } from './latestYear';
import { initLatestYear } from './initYear';
import { FORM_DEFAULTS, parseForm } from '../../custom/params';
import { START_DEFAULTS } from '../../data/start';
import { yearLabel } from '../../data/format';

const index = { format: 'x', generated: '2026-12-12', years: { '2024': {}, '2025': {}, '2026': {} } };
vi.mock('../../v6/prices', () => ({ loadNodesIndex: vi.fn() }));
vi.mock('../data/live', () => ({ loadMeta: vi.fn(async () => undefined) }));
import { loadNodesIndex } from '../../v6/prices';
import { loadMeta } from '../data/live';

afterEach(() => { resetLatestYearForTests(); vi.mocked(loadNodesIndex).mockReset(); vi.mocked(loadMeta).mockReset(); vi.mocked(loadMeta).mockResolvedValue(undefined); });

describe('the default year follows the node index', () => {
  it('is the latest year in the index', () => {
    expect(latestYearOf(index)).toBe(2026);
    expect(latestYearOf({ years: { '2025': {}, '2027': {}, '2026': {} } })).toBe(2027);
    expect(latestYearOf({ years: {} })).toBeNull();
    expect(latestYearOf(null)).toBeNull();
    expect(latestYearOf({ years: { junk: {} } })).toBeNull();
  });

  it('starts at the fallback, and takes the index once it is read', async () => {
    expect(latestYear()).toBe(FALLBACK_YEAR);
    vi.mocked(loadNodesIndex).mockResolvedValue({ ...index, years: { ...index.years, '2027': {} } } as never);
    const seen: number[] = [];
    onLatestYear((y) => seen.push(y));
    expect(await initLatestYear()).toBe(2027);
    expect(latestYear()).toBe(2027);
    expect(seen).toEqual([2027]);
  });

  it('takes the year of the last day with prices from meta.json, without reading the node index', async () => {
    vi.mocked(loadMeta).mockResolvedValue({ generated: '2027-01-05', through: { prices: '2027-01-04' } });
    expect(await initLatestYear()).toBe(2027);
    expect(loadNodesIndex).not.toHaveBeenCalled();
  });

  it('keeps the fallback when the site has no node index or it cannot be read', async () => {
    vi.mocked(loadNodesIndex).mockResolvedValue(null);
    expect(await initLatestYear()).toBe(FALLBACK_YEAR);
    vi.mocked(loadNodesIndex).mockRejectedValue(new Error('offline'));
    expect(await initLatestYear()).toBe(FALLBACK_YEAR);
  });

  it('does not notify when the year does not change', () => {
    const fn = vi.fn();
    onLatestYear(fn);
    setLatestYear(FALLBACK_YEAR);
    expect(fn).not.toHaveBeenCalled();
  });

  it('the scenario defaults, the start battery and the year label all move with it', () => {
    expect(FORM_DEFAULTS.startDate).toBe(`${FALLBACK_YEAR}-01-01`);
    expect(START_DEFAULTS.year).toBe(FALLBACK_YEAR);
    expect(parseForm('', []).startDate).toBe(`${FALLBACK_YEAR}-01-01`);
    expect(yearLabel(FALLBACK_YEAR)).toBe(`${FALLBACK_YEAR} YTD`);
    setLatestYear(2027);
    expect(FORM_DEFAULTS.startDate).toBe('2027-01-01');
    expect(FORM_DEFAULTS.endDate).toBe('2027-12-31');
    expect(START_DEFAULTS.year).toBe(2027);
    expect(parseForm('', []).endDate).toBe('2027-12-31');
    expect(yearLabel(2027)).toBe('2027 YTD');
    expect(yearLabel(2026)).toBe('2026');
    // An address that names a year keeps it.
    expect(parseForm('year=2025', []).startDate).toBe('2025-01-01');
  });
});
