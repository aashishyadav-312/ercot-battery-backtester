import { describe, expect, it } from 'vitest';
import { readParams } from './address';
import { CSV_COLUMNS, largeLoadCsvRows } from './csv';
import { sizeFor, verdictInputs, yearView } from './model';

const price = new Float64Array(192).fill(30);
for (let i = 40; i < 52; i++) price[i] = 1000;
const view = yearView(2025, { startMs: Date.UTC(2025, 0, 1), stepMs: 900_000, price }, { mode: 'price', usdPerMwh: 500 }, 100, 25);

describe('largeLoadCsvRows', () => {
  it('puts the inputs, curtailment, battery, earnings and verdict in one long table', () => {
    const p = readParams('#/battery/large-load?loc=HB_NORTH');
    const sized = sizeFor([view], p)!;
    const floors = [{ rf: 25, energyUsd: 1000, ancillaryUsd: 0, fourCpUsd: 200, servedMwh: 90, shortMwh: 10 }];
    const rows = largeLoadCsvRows({ p, seriesCode: 'HB_NORTH', year: 2025, sized, floors, verdictInputs: verdictInputs({ p, size: sized.size, summary: sized.summary, earningsUsdYr: 1000, fourCpUsdYr: 200 }) });
    const sections = new Set(rows.map((r) => r.section));
    expect([...sections]).toEqual(['inputs', 'curtailment', 'battery', 'earnings', 'verdict']);
    expect(rows.every((r) => Object.keys(r).join() === CSV_COLUMNS.join())).toBe(true);
    expect(rows.find((r) => r.section === 'curtailment' && r.item === 'events')!.value).toBe(1);
    expect(rows.find((r) => r.section === 'earnings' && r.item === 'total')!.value).toBe(1200);
    expect(rows.find((r) => r.section === 'earnings' && r.item === 'curtailed load served')!.value).toBe(0.9);
    expect(rows.filter((r) => r.section === 'verdict')).toHaveLength(3);
  });
});
