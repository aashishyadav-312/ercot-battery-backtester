// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DATA_URL, resetLiveForTests } from '../data/live';
import { loadBatteries, nearby, nearbyUnits, parseBatteries, useBatteries, type BatteryUnit } from './nearby';
import { DEFAULT_RADIUS_MILES, KM_PER_MILE } from './config';

// One degree of latitude is 111.195 km on the 6371.0088 km sphere, so offsets are easy to place.
const KM_PER_DEG = (Math.PI / 180) * 6371.0088;
const north = (miles: number) => 31 + (miles * KM_PER_MILE) / KM_PER_DEG;

const unit = (name: string, miles: number, mw: number, status: BatteryUnit['status'], extra: Partial<BatteryUnit> = {}): BatteryUnit => ({
  name, owner: 'o', county: 'Ector', lat: north(miles), lon: -102, mw, mwh: null, status, online: '2027-01', source: 'eia860m', ...extra,
});

const UNITS: BatteryUnit[] = [
  unit('Near op', 10, 100, 'operating', { mwh: 200 }),
  unit('Far op', 49.9, 50, 'operating', { mwh: 100 }),
  unit('Out op', 51, 999, 'operating'),
  unit('Planned A', 20, 200, 'planned', { ia: true, inr: '23INR0001' }),
  unit('Queue A', 30, 150.5, 'queue', { source: 'ercot-gis', approx: 'county', ia: true }),
  unit('Queue B', 40, 99.5, 'queue', { source: 'ercot-gis', approx: 'county', ia: false }),
  unit('Queue C', 60, 500, 'queue', { source: 'ercot-gis', approx: 'county' }),
];

describe('nearby', () => {
  it('uses 50 miles by default and counts only units inside it', () => {
    expect(DEFAULT_RADIUS_MILES).toBe(50);
    const n = nearby(UNITS, 31, -102);
    expect(n.operating.units).toBe(2);
    expect(n.operating.mw).toBe(150);
    expect(n.planned.units).toBe(1);
    expect(n.queue.units).toBe(2);
    expect(n.queue.mw).toBe(250);
  });

  it('adds up energy only where it is known and says how many units report it', () => {
    const n = nearby(UNITS, 31, -102);
    expect(n.operating.mwh).toBe(300);
    expect(n.operating.mwhUnits).toBe(2);
    expect(n.planned.mwh).toBeNull();
    expect(n.planned.mwhUnits).toBe(0);
    expect(n.queue.mwh).toBeNull();
  });

  it('flags county-centre positions and counts signed agreements', () => {
    const n = nearby(UNITS, 31, -102);
    expect(n.queue.approxUnits).toBe(2);
    expect(n.operating.approxUnits).toBe(0);
    expect(n.queue.signed).toEqual({ mw: 150.5, units: 1 });
    expect(n.planned.signed).toEqual({ mw: 200, units: 1 });
    expect(n.operating.signed).toEqual({ mw: 0, units: 0 });
  });

  it('widens and narrows with the radius, and a unit on the ring counts', () => {
    expect(nearby(UNITS, 31, -102, 100).queue.units).toBe(3);
    expect(nearby(UNITS, 31, -102, 25).operating.units).toBe(1);
    expect(nearby([unit('edge', 25, 5, 'operating')], 31, -102, 25.0001).operating.units).toBe(1);
    expect(nearby([unit('over', 25.5, 5, 'operating')], 31, -102, 25).operating.units).toBe(0);
  });

  it('has no floating-point dust in totals', () => {
    const many = Array.from({ length: 10 }, (_, i) => unit(`U${i}`, 1 + i, 0.1, 'queue'));
    expect(nearby(many, 31, -102).queue.mw).toBe(1);
  });

  it('returns empty buckets with no units', () => {
    const n = nearby([], 31, -102);
    expect(n.operating).toEqual({ mw: 0, mwh: null, units: 0, mwhUnits: 0, approxUnits: 0, signed: { mw: 0, units: 0 } });
    expect(n.queue).toEqual(n.operating);
  });
});

describe('nearbyUnits', () => {
  it('lists units nearest first with their distance in miles, ties by name', () => {
    const list = nearbyUnits([...UNITS, unit('A tie', 10, 1, 'planned')], 31, -102);
    expect(list.map((u) => u.name)).toEqual(['A tie', 'Near op', 'Planned A', 'Queue A', 'Queue B', 'Far op']);
    expect(list[1].distanceMi).toBeCloseTo(10, 3);
    expect(list.at(-1)!.distanceMi).toBeCloseTo(49.9, 3);
  });
});

describe('parseBatteries', () => {
  const good = { generated: '2026-11-30T00:00:00Z', source: 's', asOf: '2026-11-30', sources: [], units: UNITS };
  it('keeps good units and skips odd ones', () => {
    const f = parseBatteries({ ...good, units: [...UNITS, { name: 'x', status: 'gone', lat: 1, lon: 1, mw: 1 }, { name: 'y', status: 'queue', lat: null, lon: 1, mw: 1 }, null] })!;
    expect(f.units).toHaveLength(UNITS.length);
  });
  it('gives null for a file that is not the contract', () => {
    expect(parseBatteries(null)).toBeNull();
    expect(parseBatteries({ units: 'no' })).toBeNull();
    expect(parseBatteries({ units: [] })).toBeNull(); // no asOf
  });
});

// The file the build script writes (data-live worktree, when present): same contract, real data.
const live = resolve(__dirname, '../../../../.data-live/assets/batteries.json');
let real: unknown = null;
try {
  real = JSON.parse(readFileSync(live, 'utf8'));
} catch {
  /* worktree not checked out: the contract test below is skipped */
}
describe.skipIf(!real)('assets/batteries.json from data-live', () => {
  it('parses, and a West Texas point has batteries in all three states', () => {
    const f = parseBatteries(real)!;
    expect(f.units.length).toBeGreaterThan(500);
    const n = nearby(f.units, 31.9, -102.4, 100);
    expect(n.operating.units).toBeGreaterThan(0);
    expect(n.queue.units).toBeGreaterThan(0);
    expect(f.sources.map((s) => s.id)).toEqual(['eia860m', 'ercot-gis']);
  });
});

describe('useBatteries / loadBatteries', () => {
  beforeEach(() => resetLiveForTests());
  afterEach(() => vi.unstubAllGlobals());
  const file = { generated: 'g', source: 's', asOf: '2026-11-30', sources: [], units: UNITS };
  const stub = (files: Record<string, unknown>) => {
    const f = vi.fn(async (url: string) => {
      const path = String(url).replace(DATA_URL, '').replace(/\?.*$/, '');
      return path in files ? new Response(JSON.stringify(files[path])) : new Response('nope', { status: 404 });
    });
    vi.stubGlobal('fetch', f);
    return f;
  };

  it('fetches nothing until a component asks, then reads the file once', async () => {
    const f = stub({ 'assets/batteries.json': file });
    expect(f).not.toHaveBeenCalled();
    const a = renderHook(() => useBatteries());
    await waitFor(() => expect(a.result.current.data?.units).toHaveLength(UNITS.length));
    const b = renderHook(() => useBatteries());
    await waitFor(() => expect(b.result.current.data).toBeTruthy());
    expect(f.mock.calls.filter(([u]) => String(u).includes('batteries.json'))).toHaveLength(1);
  });

  it('holds off while disabled', () => {
    const f = stub({});
    const h = renderHook(() => useBatteries(false));
    expect(h.result.current).toEqual({ data: undefined, error: undefined, loading: false });
    expect(f).not.toHaveBeenCalled();
  });

  it('reports a missing file as an error, not a crash', async () => {
    stub({});
    const h = renderHook(() => useBatteries());
    await waitFor(() => expect(h.result.current.error).toMatch(/404/));
    await expect(loadBatteries()).rejects.toThrow(/404/);
  });
});
