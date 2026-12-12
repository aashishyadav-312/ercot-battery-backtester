import { describe, expect, it } from 'vitest';
import { nearby } from '../assets/nearby';
import { UNITS, makeReport } from './fixture';
import { buildVerdict, nearbySentence } from './verdict';

const near = nearby(UNITS, 31.84, -102.33, 50);

describe('verdict', () => {
  it('says the tier held in each year', () => {
    const v = buildVerdict(makeReport(), 2, near, 50)!;
    expect(v.headline).toBe('Top 10% of ERCOT nodes for 2-hour batteries in each of 2024, 2025 and 2026 YTD.');
    expect(v.tier).toBe('Top 10%');
  });
  it('says "in 2 of 3 years" when the tier held in two and no better-than-half tier held in all', () => {
    const v = buildVerdict(makeReport({ pct: { '4': { '2024': 40, '2025': 95, '2026': 96 } } }), 4, near, 50)!;
    expect(v.headline).toBe('Top 10% of ERCOT nodes for 4-hour batteries in 2 of 3 years (2025 and 2026 YTD).');
  });
  it('leads with the best tier that held every year when the latest tier did not', () => {
    const v = buildVerdict(makeReport({ pct: { '2': { '2024': 87, '2025': 88, '2026': 93 } } }), 2, near, 50)!;
    expect(v.headline).toBe('Top 25% of ERCOT nodes for 2-hour batteries in each of 2024, 2025 and 2026 YTD, and Top 10% in 2026 YTD.');
    expect(v.tier).toBe('Top 10%');
  });
  it('uses the latest year for the tier, and handles Top 25% and a bottom-half case', () => {
    expect(buildVerdict(makeReport(), 1, near, 50)!.headline).toBe('Top 25% of ERCOT nodes for 1-hour batteries in each of 2024, 2025 and 2026 YTD.');
    const low = makeReport({ pct: { '2': { '2024': 70, '2025': 30, '2026': 20 } } });
    expect(buildVerdict(low, 2, null, 50)!.headline).toBe('Bottom half of ERCOT nodes for 2-hour batteries in 2 of 3 years (2025 and 2026 YTD).');
  });
  it('names a single year and a pair of years', () => {
    expect(buildVerdict(makeReport({ pct: { '2': { '2026': 95 } } }), 2, null, 50)!.headline).toBe('Top 10% of ERCOT nodes for 2-hour batteries in 2026 YTD.');
    expect(buildVerdict(makeReport({ pct: { '2': { '2025': 95, '2026': 96 } } }), 2, null, 50)!.headline).toContain('in both 2025 and 2026 YTD');
  });
  it('is null for a hub, which has no percentile', () => {
    expect(buildVerdict(makeReport({ kind: 'hub', pct: {} }), 2, null, 50)).toBeNull();
  });
  it('builds the neighbours sentence from the batteries file and leaves it out without one', () => {
    const v = buildVerdict(makeReport(), 2, near, 50)!;
    expect(v.nearby).toBe('250 MW operating and 1,030 MW planned or in the queue within 50 miles. 780 MW of that has a signed interconnection agreement.');
    expect(buildVerdict(makeReport(), 2, null, 50)!.nearby).toBeNull();
    expect(nearbySentence(nearby([], 31, -102, 50), 50)).toBe('No batteries operating, planned or in the queue within 50 miles.');
  });
});
