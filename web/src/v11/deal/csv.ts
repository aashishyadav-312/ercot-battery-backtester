// "Download CSV": every number on the page in one long table, one row per number.
import type { CsvRow } from '../../v6/ui/chartCsv';
import type { DealParams } from './address';
import { DEBT_ORDER, DEBT_SHORT } from './config';
import type { DealView, EquityKey } from './model';

export const CSV_COLUMNS = ['section', 'item', 'period', 'value', 'unit', 'note'] as const;
const row = (r: Partial<CsvRow> & { section: string; item: string }): CsvRow => Object.fromEntries(CSV_COLUMNS.map((c) => [c, r[c] ?? null])) as CsvRow;
const r2 = (v: number): number => Math.round(v * 100) / 100;
const EQUITY: EquityKey[] = ['tolled', 'p90', 'p50', 'p10'];

export function dealCsvRows(p: DealParams, view: DealView | null): CsvRow[] {
  const out: CsvRow[] = [];
  const put = (x: Parameters<typeof row>[0]) => out.push(row(x));
  put({ section: 'inputs', item: 'node', value: p.loc });
  put({ section: 'inputs', item: 'battery length', value: p.rd, unit: 'hours' });
  put({ section: 'inputs', item: 'merchant revenue source', value: p.src === 'range' ? 'range from history' : 'my numbers' });
  if (!view) return out;
  const t = view.terms;
  const a = view.assumptions;
  put({ section: 'inputs', item: 'toll offer', value: r2(view.toll), unit: '$/kW-month', note: p.tp === null ? 'starting point, assumption' : null });
  put({ section: 'inputs', item: 'toll term', value: t.tollTermYears, unit: 'years' });
  put({ section: 'inputs', item: 'energy cost', value: a.costPerKwh, unit: '$/kWh', note: 'assumption' });
  put({ section: 'inputs', item: 'power cost', value: a.powerCostPerKw ?? 0, unit: '$/kW', note: 'assumption' });
  put({ section: 'inputs', item: 'fixed O&M', value: a.omPerKwYr, unit: '$/kW-yr', note: 'assumption' });
  put({ section: 'inputs', item: 'project life', value: a.lifeYears, unit: 'years' });
  put({ section: 'inputs', item: 'capacity fade', value: r2((a.fade ?? 0) * 100), unit: '%/yr', note: 'assumption' });
  put({ section: 'inputs', item: 'revenue decline', value: r2(a.decline * 100), unit: '%/yr', note: 'assumption' });
  put({ section: 'inputs', item: 'lender haircut', value: r2(t.haircut * 100), unit: '%', note: 'assumption' });
  put({ section: 'inputs', item: 'coverage, tolled', value: t.dscrTolled, unit: 'x' });
  put({ section: 'inputs', item: 'coverage, merchant P50', value: t.dscrP50, unit: 'x', note: 'assumption' });
  put({ section: 'inputs', item: 'coverage, merchant P90', value: t.dscrP90, unit: 'x', note: 'assumption' });
  put({ section: 'inputs', item: 'tenor', value: t.tenorYears, unit: 'years', note: 'assumption' });
  put({ section: 'inputs', item: 'base rate', value: r2(t.baseRate * 100), unit: '%', note: 'assumption' });
  put({ section: 'inputs', item: 'margin, tolled', value: Math.round(t.spreadTolled * 10_000), unit: 'bps', note: 'assumption' });
  put({ section: 'inputs', item: 'margin, merchant', value: Math.round(t.spreadMerchant * 10_000), unit: 'bps', note: 'assumption' });
  put({ section: 'inputs', item: 'tax credit', value: r2(t.itc * 100), unit: '%', note: 'assumption' });
  put({ section: 'inputs', item: 'equity discount rate', value: r2(t.discountRate * 100), unit: '%', note: 'assumption' });
  (['p90', 'p50', 'p10'] as const).forEach((k) => put({ section: 'range', item: `merchant ${k.toUpperCase()}, year one`, value: r2(view.range[k]), unit: '$/kW-yr', note: k === 'p90' ? 'downside' : k === 'p10' ? 'upside' : null }));
  const r = view.result;
  put({ section: 'toll', item: 'share of resampled years that beat the toll', value: r.beatShare === null ? null : r2(r.beatShare), unit: 'share', note: 'a share of resampled past years, not a probability' });
  put({ section: 'toll', item: 'break-even toll', value: r.breakEvenToll, unit: '$/kW-month' });
  r.series.p50.forEach((_, i) => {
    const period = `year ${i + 1}`;
    put({ section: 'revenue', item: 'merchant P90', period, value: r2(r.series.p90[i]), unit: '$/kW' });
    put({ section: 'revenue', item: 'merchant P50', period, value: r2(r.series.p50[i]), unit: '$/kW' });
    put({ section: 'revenue', item: 'merchant P10', period, value: r2(r.series.p10[i]), unit: '$/kW' });
    put({ section: 'revenue', item: 'toll case', period, value: r2(r.series.toll[i]), unit: '$/kW', note: 'toll for its term, then merchant P90 (the debt sizing view)' });
  });
  put({ section: 'cost', item: 'cost after the tax credit', value: r2(r.netCapex), unit: '$/kW' });
  DEBT_ORDER.forEach((k) => {
    const d = r.debt[k];
    put({ section: 'debt', item: `${DEBT_SHORT[k]} debt`, value: r2(d.debt), unit: '$/kW', note: k === r.bindingCase ? 'sets the merchant loan' : null });
    put({ section: 'debt', item: `${DEBT_SHORT[k]} level payment`, value: r2(d.payment), unit: '$/kW-yr' });
    put({ section: 'debt', item: `${DEBT_SHORT[k]} share of cost after the tax credit`, value: r2(r.debtShare[k]), unit: 'share' });
  });
  EQUITY.forEach((k) => {
    const e = r.equity[k];
    put({ section: 'equity', item: `${k === 'tolled' ? 'tolled' : `merchant ${k.toUpperCase()}`} IRR`, value: e.irr === null ? null : r2(e.irr), unit: 'share', note: 'before income tax' });
    put({ section: 'equity', item: `${k === 'tolled' ? 'tolled' : `merchant ${k.toUpperCase()}`} NPV`, value: r2(e.npv), unit: '$/kW' });
    put({ section: 'equity', item: `${k === 'tolled' ? 'tolled' : `merchant ${k.toUpperCase()}`} equity in`, value: r2(e.equity), unit: '$/kW' });
  });
  return out;
}
