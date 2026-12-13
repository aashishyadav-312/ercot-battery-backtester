import { describe, expect, it } from 'vitest';
import { readParams } from './address';
import { CSV_COLUMNS, dealCsvRows } from './csv';
import { viewDeal } from './model';
import { fanOption, debtOption } from './charts';

const RANGE = { p90: 44.2, p50: 52.3, p10: 62.4, totals: Float64Array.from([40, 44.2, 48, 52.3, 56, 62.4, 70, 80]) };
const p = readParams('#/battery/deal?loc=X&rd=2&tp=3');
const theme = { blue: '#00f', orange: '#f80', text: '#000', muted: '#555', grid: '#ddd', axis: '#999', tooltipBg: '#fff', tooltipBorder: '#ccc' } as never;

describe('Deal CSV', () => {
  it('has the same columns on every row and names the inputs, range, toll, debt and equity', () => {
    const rows = dealCsvRows(p, viewDeal(p, RANGE));
    expect(rows.length).toBeGreaterThan(40);
    for (const r of rows) expect(Object.keys(r)).toEqual([...CSV_COLUMNS]);
    const sections = new Set(rows.map((r) => r.section));
    for (const s of ['inputs', 'range', 'toll', 'revenue', 'cost', 'debt', 'equity']) expect(sections.has(s), s).toBe(true);
    expect(rows.find((r) => r.item === 'share of resampled years that beat the toll')!.note).toMatch(/not a probability/);
  });

  it('lists only the inputs when there is no range', () => {
    expect(dealCsvRows(p, null).map((r) => r.section)).toEqual(['inputs', 'inputs', 'inputs']);
  });
});

describe('Deal charts', () => {
  const v = viewDeal(p, RANGE)!;
  it('draws the toll only over its term and the band from P90 to P10', () => {
    const opt = fanOption({ series: v.result.series, tollYears: 7, tollPerYear: 36 })(theme) as { series: { name: string; data: (number | null)[] }[] };
    const toll = opt.series.find((s) => s.name === 'Toll')!;
    expect(toll.data.filter((x) => x !== null)).toHaveLength(7);
    expect(toll.data.slice(0, 7).every((x) => x === 36)).toBe(true);
    const base = opt.series.find((s) => s.name === 'base')!;
    const band = opt.series.find((s) => s.name === 'band')!;
    expect(base.data[0]! + band.data[0]!).toBeCloseTo(v.result.series.p10[0], 9);
  });

  it('colours the binding debt case differently', () => {
    const d = v.result;
    const opt = debtOption({ debt: { tolled: d.debt.tolled.debt, p50: d.debt.p50.debt, p90: d.debt.p90.debt }, binding: d.bindingCase, share: d.debtShare })(theme) as { series: { data: { itemStyle: { color: string } }[] }[] };
    const colors = opt.series[0].data.map((x) => x.itemStyle.color);
    expect(colors.filter((c) => c === '#f80')).toHaveLength(1);
  });
});
