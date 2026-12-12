import { describe, expect, it } from 'vitest';
import { compareHash, dirOf, pointsText, savedDate, shortDate, signedPct, weekText } from './format';
import { parseCompare } from '../../v6/scenario/scenario';

describe('format', () => {
  it('writes signed percentages and directions', () => {
    expect(signedPct(0.124)).toBe('+12%');
    expect(signedPct(-0.0801)).toBe('−8%');
    expect(signedPct(0.001)).toBe('0%');
    expect(signedPct(null)).toBe('–');
    expect([dirOf(0.2), dirOf(-0.2), dirOf(0), dirOf(null)]).toEqual(['up', 'down', 'flat', 'none']);
  });
  it('writes rank moves in points', () => {
    expect(pointsText(4)).toBe('Up 4 points');
    expect(pointsText(-1)).toBe('Down 1 point');
    expect(pointsText(-14.64)).toBe('Down 14.6 points');
    expect(pointsText(0)).toBe('No change');
    expect(pointsText(null)).toBe('No change on file');
  });
  it('writes dates', () => {
    expect(weekText({ from: '2026-12-07', to: '2026-12-13' })).toBe('Dec 7 to Dec 13');
    expect(weekText({ from: '2025-12-29', to: '2026-01-04' })).toBe('Dec 29, 2025 to Jan 4, 2026');
    expect(weekText(null)).toBeNull();
    expect(shortDate('2026-12-10', true)).toBe('Dec 10, 2026');
    expect(shortDate('nope')).toBeNull();
    expect(savedDate('2026-12-12T20:00:00.000Z')).toBe('Dec 12, 2026');
    expect(savedDate('x')).toBe('');
  });
  it('builds the Battery compare address: the first node runs, the others are compared', () => {
    expect(compareHash(['A_RN'])).toBeNull();
    const h = compareHash(['A_RN', 'B_RN', 'C_RN', 'D_RN'], 2026, 2)!;
    const q = new URLSearchParams(h.split('?')[1]);
    expect(h.startsWith('#/battery?')).toBe(true);
    expect(q.get('loc')).toBe('A_RN');
    expect(q.get('dur')).toBe('2');
    expect(parseCompare(q.get('cmp'))).toEqual([{ location: 'B_RN', year: 2026, durationH: 2 }, { location: 'C_RN', year: 2026, durationH: 2 }]);
  });
});
