// Test fixtures only (never imported by the app): small congestion files in the shapes of docs/v12-progress-4.md.
const m = (a: number): number[] => Array.from({ length: 12 }, (_, i) => a + i * 10);
const price = (a: number): (number | null)[] => Array.from({ length: 12 }, (_, i) => (i === 11 ? null : a + i));

export const INDEX = { format: 1, years: [2025, 2026], through: '2026-12-12', projectsAsOf: '2026-10-01' };

export const CONSTRAINTS_2026 = {
  format: 1, year: 2026,
  constraints: [
    { id: 'NELRIO', name: 'NELRIO', monitored: 'NELRIO_RIOHONDO', contingency: 'DCKTBAS', kv: 138, hours: m(100), meanShadow: price(20), maxShadow: price(90), hoursYear: 1860 },
    { id: 'WESTEX', name: 'WESTEX', monitored: '', interface: true, contingency: 'BASECASE', kv: null, hours: [5, 0, 0, 40, 10, 0, 0, 0, 60, 0, 0, 0], meanShadow: [30, null, null, 55, 12, null, null, null, 70, null, null, null], maxShadow: [60, null, null, 100, 20, null, null, null, 120, null, null, null], hoursYear: 115 },
    { id: 'HMLTN', name: 'HMLTN', monitored: 'HMLTN_BRADY', contingency: '', kv: 345, hours: m(10), meanShadow: price(8), maxShadow: price(40), hoursYear: 780 },
  ],
};

export const NODES_2026 = {
  format: 1, year: 2026,
  nodes: {
    COYOTE_ESS1: [
      { c: 'WESTEX', contribution: 3.4, lift: 18, share: 0.19, hours: 115 },
      { c: 'NELRIO', contribution: -0.8, lift: -2, share: 0.4, hours: 1860, steady: -0.1, fewHours: true },
    ],
    OTHER_NODE: [{ c: 'WESTEX', contribution: 1.2, lift: 6, share: 0.2, hours: 115 }],
    SOUTH_NODE: [{ c: 'NELRIO', contribution: 2.5, lift: 6, share: 0.4, hours: 1860 }],
  },
};

const project = (over: Record<string, unknown>) => ({
  id: 'P', title: 'A project', owner: 'AEP Texas', status: 'Planned', inService: '2027-05-01', dateKind: 'projected', datePassed: false, kv: 345,
  counties: [], stations: [], sheet: 'Planned', matched: [], ...over,
});

export const PROJECTS = {
  format: 1,
  projects: [
    project({ id: '1', title: 'Rio Hondo to Nelrio 138 kV rebuild', inService: '2027-05-01', matched: [{ c: 'NELRIO', kind: 'element' }] }),
    project({ id: '2', title: 'Valley reliability upgrade', inService: '2026-03-01', datePassed: true, matched: [{ c: 'NELRIO', kind: 'county' }] }),
    project({ id: '3', title: 'Border loop', status: 'Completed', sheet: 'Completed', inService: '2026-01-15', matched: [{ c: 'NELRIO', kind: 'county' }] }),
    project({ id: '4', title: 'West Texas export 765 kV', inService: '2029-12-01', kv: 765, matched: [{ c: 'WESTEX', kind: 'element' }] }),
    project({ id: '5', title: 'Undated future line', inService: null, sheet: 'Future', status: 'Future', matched: [{ c: 'NELRIO', kind: 'county' }] }),
  ],
};
