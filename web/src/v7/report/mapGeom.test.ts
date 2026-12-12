import { describe, expect, it } from 'vitest';
import { project } from '../../data/home';
import { citiesInView, ringEllipse, spreadMarks, unitRadius, viewFor } from './mapGeom';

describe('map geometry', () => {
  it('draws the 50-mile ring as an ellipse that matches the projection', () => {
    const r = ringEllipse(31.84, -102.33, 50);
    // 80.47 km is 0.7236 degrees of latitude; the projection is 47.5 units per degree of latitude.
    expect(r.ry).toBeCloseTo(0.7236 * 47.5, 1);
    expect(r.rx).toBeGreaterThan(r.ry * 0.7);
    expect([r.cx, r.cy]).toEqual(project(-102.33, 31.84));
  });
  it('sizes marks by the square root of MW, between 1 and 4 units', () => {
    expect(unitRadius(0)).toBe(1);
    expect(unitRadius(100)).toBeCloseTo(1.7, 5);
    expect(unitRadius(1e6)).toBe(4);
  });
  it('picks a view that holds the whole ring', () => {
    const v = viewFor(31.84, -102.33, 50);
    const r = ringEllipse(31.84, -102.33, 50);
    expect(v.w).toBeGreaterThanOrEqual(r.rx * 2);
  });
  it('spreads marks that share a point and leaves the first where it is', () => {
    const out = spreadMarks([{ x: 10, y: 10 }, { x: 10, y: 10 }, { x: 10, y: 10 }, { x: 50, y: 50 }]);
    expect(out[0]).toEqual([10, 10]);
    expect(out[1]).not.toEqual([10, 10]);
    expect(out[1]).not.toEqual(out[2]);
    expect(out[3]).toEqual([50, 50]);
  });
  it('labels the biggest cities inside the view', () => {
    const [x, y] = project(-102.33, 31.84);
    void x; void y;
    const places = [
      { name: 'Odessa', kind: 'city' as const, county: 'Ector', pop: 100, lat: 31.85, lon: -102.37 },
      { name: 'Midland', kind: 'city' as const, county: 'Midland', pop: 130, lat: 32, lon: -102.08 },
      { name: 'Houston', kind: 'city' as const, county: 'Harris', pop: 2000, lat: 29.76, lon: -95.37 },
    ];
    expect(citiesInView(places, viewFor(31.84, -102.33, 50)).map((c) => c.name)).toEqual(['Midland', 'Odessa']);
  });
});
