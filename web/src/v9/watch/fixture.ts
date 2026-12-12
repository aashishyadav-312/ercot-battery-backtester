// Test fixtures only (never imported by the app): a digest in the shape of docs/PLAN_V9.md ("Digest files on data-live").
export const DIGEST = {
  week: { from: '2026-12-07', to: '2026-12-13' },
  through: '2026-12-10',
  nodes: {
    AAA_RN: { spread7: 66, spread28: 60, spreadChange: 0.1, spreadWeeks: [50, 55, 60, 58, 66], mtd: 8.8, mtdLastYear: 8, pct30: 92, pct30Prev: 88 },
    BBB_RN: { spread7: 30, spread28: 40, spreadChange: -0.25, spreadWeeks: [45, 42, 38, 35, 30], mtd: 3, mtdLastYear: 4, pct30: 40.4, pct30Prev: 55 },
    CCC_RN: { spread7: null, spread28: 20, spreadChange: null, mtd: null, mtdLastYear: null, pct30: null, pct30Prev: null },
  },
  assetsAdded: [
    { name: 'Newton BESS', mw: 100, status: 'Operating', county: 'Ector', nearNodes: ['AAA_RN', 'BBB_RN'] },
    { name: 'Other BESS', mw: 50, status: 'Planned', county: 'Pecos', nearNodes: ['BBB_RN'] },
  ],
  fleetLatest: { month: '2026-09', top: [], movers: [] },
  brief: {
    movers: [{ code: 'AAA_RN', change: 4 }, 'BBB_RN fell 14.6 points'],
    queue: [{ name: 'Sun Storage', mw: 200, county: 'Pecos', status: 'Planned' }],
    fleet: [{ text: 'COY_ESR1 led September at $36.00 per kW' }],
  },
  generated: '2026-12-14',
  source: 'test',
  asOf: '2026-12-10',
};
