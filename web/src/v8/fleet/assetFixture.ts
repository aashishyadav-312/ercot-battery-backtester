// Test fixtures only (never imported by the app): one battery's files in the shapes of docs/PLAN_V8.md.
import type { AssetFile, FleetIndex, OutputFile } from './assetData';

export const INDEX: FleetIndex = {
  months: ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09'],
  latest: '2026-09', generated: '2026-12-12', source: 'ERCOT 60-day disclosure', asOf: '2026-12-12',
};

const month = (m: string, over: Record<string, unknown> = {}) => ({
  month: m, energy: 2_000_000, as: 500_000, total: 2_500_000, perKw: 25, opportunity: 40, capture: 0.5, rank: 12, rankPrev: 15, daysCovered: 30, daysInMonth: 30, ...over,
});

/** A 100 MW / 200 MWh battery at node COY_RN, with six published months (March is missing days) and every day of July to September. */
export function makeAsset(over: Partial<AssetFile> & Record<string, unknown> = {}): Record<string, unknown> {
  const daily: Record<string, unknown> = {};
  for (const [m, n] of [['2026-07', 31], ['2026-08', 31], ['2026-09', 30]] as const) {
    for (let d = 1; d <= n; d++) {
      const date = `${m}-${String(d).padStart(2, '0')}`;
      if (date === '2026-07-09' || date === '2026-07-11') continue; // not posted by ERCOT
      daily[date] = { energy: 1000 * d, as: 100, mwhOut: 150, mwhIn: 175 };
    }
  }
  daily['2026-08-15'] = { energy: -400, as: 50, mwhOut: 10, mwhIn: 20 };
  return {
    id: 'COY_ESR1', name: 'Coyote Flats BESS', owner: 'Owner LLC', county: 'Ector', node: 'COY_RN', mw: 100, mwh: 200, matched: true, online: '2024-05',
    months: [
      month('2026-04', { total: 2_000_000, perKw: 20, capture: 0.4, rank: 20, rankPrev: null }),
      month('2026-05', { perKw: 22, capture: 0.45, rank: 18, rankPrev: 20 }),
      month('2026-06', { perKw: 24, capture: 0.5, rank: 15, rankPrev: 18 }),
      month('2026-07', { perKw: 26, capture: 0.55, rank: 15, rankPrev: 15 }),
      month('2026-08', { perKw: 28, capture: 0.6, rank: 14, rankPrev: 15 }),
      month('2026-09', { energy: 3_000_000, as: 600_000, perKw: 36, opportunity: 50, capture: 0.6, rank: 12, rankPrev: 14 }),
    ],
    daily, ...over,
  };
}

/** 15-minute output for a month starting at local midnight (05:00 UTC in summer): index i is t0 + 15 min x i. `fill` sets one value per index. */
export function makeOutput(month: string, fill: (i: number) => [number | null, number | null]): OutputFile {
  const n = ({ '2026-07': 31, '2026-08': 31, '2026-09': 30 } as Record<string, number>)[month] * 96;
  const net: (number | null)[] = [];
  const soc: (number | null)[] = [];
  for (let i = 0; i < n; i++) { const [a, b] = fill(i); net.push(a); soc.push(b); }
  return { id: 'COY_ESR1', month, t0: `${month}-01T05:00:00Z`, stepMin: 15, netMw: net, socMwh: soc };
}
