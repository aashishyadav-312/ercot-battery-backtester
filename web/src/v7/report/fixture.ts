// Test fixtures only (never imported by the app): a small report in the shape of docs/PLAN_V7.md, and a few batteries around it.
import type { ReportFile } from './model';
import type { BatteryUnit } from '../assets/nearby';

const m = (a: number): (number | null)[] => Array.from({ length: 12 }, (_, i) => (a + i) / 2);
const part = (a: number): (number | null)[] => [...m(a).slice(0, 11), null];

export function makeReport(over: Partial<ReportFile> = {}): ReportFile {
  const years = (d: number) => ({ '2024': { [d]: { pf: m(4), plan: m(3) } }, '2025': { [d]: { pf: m(5), plan: m(4) } }, '2026': { [d]: { pf: part(6), plan: part(5) } } });
  const merge = (...xs: Record<string, Record<string, unknown>>[]) => {
    const out: Record<string, Record<string, unknown>> = {};
    for (const x of xs) for (const [y, v] of Object.entries(x)) out[y] = { ...out[y], ...v };
    return out;
  };
  const prem = (d: number): [string, number | null][] => {
    const rows: [string, number | null][] = [];
    for (const y of [2024, 2025, 2026]) for (let i = 1; i <= 12; i++) { if (y === 2026 && i === 12) continue; rows.push([`${y}-${String(i).padStart(2, '0')}`, (i % 4 === 0 ? -1 : 1) * d]); }
    return rows;
  };
  return {
    code: 'COYOTE_ESS1', kind: 'node', hub: 'HB_WEST', lz: 'LZ_WEST', county: 'Ector', lat: 31.84, lon: -102.33, through: '2026-12-10',
    years: merge(years(1), years(2), years(4)) as ReportFile['years'],
    pct: { '1': { '2024': 88.4, '2025': 91.2, '2026': 86 }, '2': { '2024': 94.1, '2025': 96.7, '2026': 93.2 }, '4': { '2024': 89, '2025': 97.8, '2026': 95.6 } },
    premium: { '1': prem(1), '2': prem(2), '4': prem(3) },
    range: {
      '1': { pf: [30, 40, 50], plan: [20, 30, 40], years: [2024, 2025, 2026], months: 35 },
      '2': { pf: [60, 70, 80], plan: [44.2, 52.3, 62.4], years: [2024, 2025, 2026], months: 35 },
      '4': { pf: [90, 100, 110], plan: [70, 80, 90], years: [2024, 2025, 2026], months: 35 },
    },
    ...over,
  };
}

const mi = (miles: number) => 31.84 + (miles * 1.609344) / 111.195;
export const unit = (name: string, miles: number, mw: number, status: BatteryUnit['status'], extra: Partial<BatteryUnit> = {}): BatteryUnit => ({
  name, owner: 'Owner LLC', county: 'Ector', lat: mi(miles), lon: -102.33, mw, mwh: null, status, online: '2027-06', source: 'eia860m', ...extra,
});

export const UNITS: BatteryUnit[] = [
  unit('Coyote Flats BESS', 4, 150, 'operating', { mwh: 300, online: '2023-06' }),
  unit('Goldsmith Storage', 18, 100, 'operating', { mwh: 200 }),
  unit('Odessa South BESS', 12, 180, 'planned', { ia: true }),
  unit('26INR0590', 22, 600, 'queue', { source: 'ercot-gis', approx: 'county', ia: true }),
  unit('27INR0088', 38, 250, 'queue', { source: 'ercot-gis', approx: 'county' }),
  unit('Far away', 80, 999, 'operating'),
];
