// "Download CSV": every number on the page in one long table, one row per number.
import { LL_COSTS } from '../config/largeload';
import type { CsvRow } from '../../v6/ui/chartCsv';
import { OPTION_LABEL, verdict, type OptionKey, type VerdictInputs } from '../sizing';
import type { LargeLoadParams } from './address';
import { triggerText } from './address';
import { floorTotal, servedShare, type FloorResult, type Sized } from './model';

export const CSV_COLUMNS = ['section', 'item', 'period', 'value', 'unit', 'note'] as const;
const row = (r: Partial<CsvRow> & { section: string; item: string }): CsvRow => Object.fromEntries(CSV_COLUMNS.map((c) => [c, r[c] ?? null])) as CsvRow;
const r2 = (v: number): number => Math.round(v * 100) / 100;

export interface CsvInput {
  p: LargeLoadParams;
  seriesCode: string;
  year: number | null;
  sized: Sized | null;
  floors: FloorResult[];
  verdictInputs: VerdictInputs | null;
}

export function largeLoadCsvRows({ p, seriesCode, year, sized, floors, verdictInputs }: CsvInput): CsvRow[] {
  const out: CsvRow[] = [];
  const put = (x: Parameters<typeof row>[0]) => out.push(row(x));
  put({ section: 'inputs', item: 'location', value: p.loc });
  put({ section: 'inputs', item: 'price series for curtailment', value: seriesCode });
  put({ section: 'inputs', item: 'year for animation and earnings', value: year });
  put({ section: 'inputs', item: 'load', value: p.lmw, unit: 'MW' });
  put({ section: 'inputs', item: 'firm grid', value: p.fmw, unit: 'MW' });
  put({ section: 'inputs', item: 'backup hours required', value: p.bh, unit: 'hours' });
  put({ section: 'inputs', item: 'backup share of load', value: p.bs, unit: 'share' });
  put({ section: 'inputs', item: 'share of events to cover', value: p.cov, unit: 'share' });
  put({ section: 'inputs', item: 'curtailment trigger', value: triggerText(p.trig), note: 'h = top hours of the year, p = $/MWh' });
  put({ section: 'inputs', item: 'reserve floor for the verdict', value: p.rf, unit: '%' });
  put({ section: 'inputs', item: 'ancillary services allowed', value: p.as ? 'yes' : 'no', note: 'assumption' });
  put({ section: 'inputs', item: 'value of earlier power', value: p.vom, unit: '$/MW-month', note: 'assumption' });
  put({ section: 'inputs', item: 'months until firm grid', value: p.wait, unit: 'months' });
  if (sized) {
    sized.years.forEach((y) => {
      const c = y.curtail;
      put({ section: 'curtailment', item: 'trigger price', period: String(y.year), value: Number.isFinite(c.triggerUsdPerMwh) ? r2(c.triggerUsdPerMwh) : null, unit: '$/MWh' });
      put({ section: 'curtailment', item: 'curtailed hours', period: String(y.year), value: r2(c.curtailedHours), unit: 'hours' });
      put({ section: 'curtailment', item: 'events', period: String(y.year), value: c.events.length });
      put({ section: 'curtailment', item: 'longest event', period: String(y.year), value: r2(c.longestEventH), unit: 'hours' });
      put({ section: 'curtailment', item: 'energy short', period: String(y.year), value: Math.round(c.energyShortMwh), unit: 'MWh' });
    });
    put({ section: 'battery', item: 'event duration that covers the chosen share', value: r2(sized.coverH), unit: 'hours' });
    put({ section: 'battery', item: 'power', value: r2(sized.size.mw), unit: 'MW' });
    put({ section: 'battery', item: 'usable energy', value: r2(sized.size.mwh), unit: 'MWh' });
    put({ section: 'battery', item: 'installed cost, low', value: Math.round(sized.size.costUsd.low), unit: '$', note: `${LL_COSTS.battery.lowUsdPerKwh} $/kWh, assumption` });
    put({ section: 'battery', item: 'installed cost, high', value: Math.round(sized.size.costUsd.high), unit: '$', note: `${LL_COSTS.battery.highUsdPerKwh} $/kWh, assumption` });
  }
  floors.forEach((f) => {
    const period = `floor ${f.rf}%`;
    put({ section: 'earnings', item: 'energy', period, value: Math.round(f.energyUsd), unit: '$ a year' });
    put({ section: 'earnings', item: 'ancillary', period, value: Math.round(f.ancillaryUsd), unit: '$ a year' });
    put({ section: 'earnings', item: '4CP avoided', period, value: Math.round(f.fourCpUsd), unit: '$ a year' });
    put({ section: 'earnings', item: 'total', period, value: Math.round(floorTotal(f)), unit: '$ a year' });
    put({ section: 'earnings', item: 'curtailed load served', period, value: r2(servedShare(f)), unit: 'share' });
  });
  if (verdictInputs) {
    const v = verdict(verdictInputs);
    (['battery', 'generators', 'wait'] as OptionKey[]).forEach((k) =>
      put({ section: 'verdict', item: OPTION_LABEL[k], value: Math.round(v.costs[k]), unit: k === 'wait' ? '$ per MW, one-off' : '$ per MW a year', note: k === v.cheapest ? 'cheapest' : null }));
  }
  return out;
}
