// Small scorecard files for the tests (never imported by the app). Six batteries, three months, every number chosen so a sum is easy to check.
import type { FleetAsset, FleetMonth } from './types';

export const MONTHS_ON_FILE = ['2026-07', '2026-08', '2026-09'];

interface Seed { id: string; name: string; owner: string | null; node: string; zone: string | null; mw: number; mwh: number; perKw: number; opp: number; cap: number; county: string | null }

export const SEEDS: Seed[] = [
  { id: 'ALPHA_BESS1', name: 'Alpha Storage', owner: 'Alpha Energy', node: 'ALPHA_RN', zone: 'LZ_WEST', mw: 100, mwh: 200, perKw: 12, opp: 10, cap: 0.8, county: 'Ector' },
  { id: 'BRAVO_BESS1', name: 'Bravo Storage', owner: 'Bravo Power', node: 'BRAVO_RN', zone: 'LZ_NORTH', mw: 50, mwh: 50, perKw: 8, opp: 9, cap: 0.6, county: 'Dallas' },
  { id: 'CHARLIE_BESS1', name: 'Charlie Storage', owner: 'Alpha Energy', node: 'CHARLIE_RN', zone: 'LZ_HOUSTON', mw: 200, mwh: 800, perKw: 6, opp: 7, cap: 0.5, county: 'Harris' },
  { id: 'DELTA_BESS1', name: 'Delta Storage', owner: null, node: 'DELTA_RN', zone: 'LZ_SOUTH', mw: 20, mwh: 40, perKw: 4, opp: 8, cap: 1.2, county: null },
  { id: 'ECHO_BESS1', name: 'Echo Storage', owner: 'Echo Grid', node: 'ECHO_RN', zone: 'LZ_SOUTH', mw: 150, mwh: 300, perKw: 10, opp: 11, cap: 0.7, county: 'Bexar' },
  { id: 'FOX_BESS1', name: 'Fox Storage', owner: 'Bravo Power', node: 'FOX_RN', zone: null, mw: 10, mwh: 10, perKw: 2, opp: 3, cap: 0.4, county: 'Webb' },
];

/** Month `i` (0 is the oldest) lifts every battery by `i` dollars, so the ranks stay the same and the medians move by one. */
export function makeMonth(month: string, i: number, opts: { days?: number; fleetDays?: number; daysInMonth?: number; unranked?: string[] } = {}): FleetMonth {
  const rows = SEEDS.slice(0, i === 0 ? 5 : SEEDS.length); // Fox Storage comes online in the second month
  const sorted = rows.map((s) => ({ s, perKw: s.perKw + i })).sort((a, b) => b.perKw - a.perKw);
  const assets: FleetAsset[] = sorted.map(({ s, perKw }, k) => ({
    id: s.id, name: s.name, owner: s.owner, county: s.county, lat: null, lon: null, node: s.node, zone: s.zone,
    mw: s.mw, mwh: s.mwh, duration: null,
    energy: Math.round(perKw * 0.75 * s.mw * 1000), ancillary: Math.round(perKw * 0.25 * s.mw * 1000), total: Math.round(perKw * s.mw * 1000),
    perKw, opportunity: s.opp + i, capture: s.cap, rank: opts.unranked?.includes(s.id) ? null : k + 1, rankPrev: i === 0 ? null : k + 1, matched: s.owner != null, identity: s.owner != null ? 'eia' : null, confidence: s.owner != null ? 'high' : null,
    days: opts.days ?? opts.fleetDays ?? null, daysInMonth: opts.daysInMonth ?? null,
  }));
  return { month, assets, daysInMonth: opts.daysInMonth ?? null, fleetDays: opts.fleetDays ?? null };
}

/** What the files look like on the wire (the plan's field names: `as` for ancillary). */
export function wire(f: FleetMonth): unknown {
  return {
    month: f.month, daysInMonth: f.daysInMonth, fleetDays: f.fleetDays,
    assets: f.assets.map((a) => ({
      id: a.id, name: a.name, owner: a.owner, county: a.county, lat: a.lat, lon: a.lon, node: a.node, zone: a.zone, mw: a.mw, mwh: a.mwh, duration: a.duration,
      energy: a.energy, as: a.ancillary, total: a.total, perKw: a.perKw, opportunity: a.opportunity, capture: a.capture,
      rank: a.rank, rankPrev: a.rankPrev, matched: a.matched, identity: a.identity, confidence: a.confidence, days: a.days, daysInMonth: a.daysInMonth,
    })),
  };
}

export const INDEX_FILE = { format: 1, assumptions: ['Real-time energy is metered output at the node price.'], months: MONTHS_ON_FILE, latest: '2026-09', generated: '2026-12-12', source: 'ERCOT NP3-965-ER and NP3-966-ER', asOf: '2026-09-30' };
