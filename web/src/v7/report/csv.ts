// "Download CSV": every number on the page, in one long table. One row per number, so it opens cleanly in a spreadsheet and a
// column filter finds the section you want. Pure, so the test can check each tile and chart is in it.
import type { CsvRow } from '../../v6/ui/chartCsv';
import type { NearbyUnit } from '../assets/nearby';
import { premiumStats, perMonth, yearTag, type ReportFile } from './model';
import { DURATIONS, type Dur } from './config';

export const CSV_COLUMNS = ['section', 'item', 'period', 'duration_h', 'strategy', 'value', 'unit', 'status', 'owner', 'mwh', 'miles', 'online', 'source'] as const;

const row = (r: Partial<CsvRow> & { section: string; item: string }): CsvRow => Object.fromEntries(CSV_COLUMNS.map((c) => [c, r[c] ?? null])) as CsvRow;
const r2 = (v: number): number => Math.round(v * 100) / 100;

export interface CsvInput {
  report: ReportFile;
  dur: Dur;
  /** Units inside the radius, nearest first; null when the batteries file is not available. */
  units: NearbyUnit[] | null;
  miles: number;
  /** Source ids to names, for the batteries rows. */
  sourceNames?: Record<string, string>;
}

export function reportCsvRows({ report: r, dur, units, miles, sourceNames = {} }: CsvInput): CsvRow[] {
  const out: CsvRow[] = [];
  const d = String(dur);
  const put = (x: Parameters<typeof row>[0]) => out.push(row(x));

  put({ section: 'node', item: 'code', period: r.code });
  put({ section: 'node', item: 'kind', period: r.kind });
  if (r.hub) put({ section: 'node', item: 'hub', period: r.hub });
  if (r.lz) put({ section: 'node', item: 'load zone', period: r.lz });
  if (r.county) put({ section: 'node', item: 'county', period: r.county });
  if (r.lat !== null) put({ section: 'node', item: 'latitude', value: r.lat, unit: 'degrees' });
  if (r.lon !== null) put({ section: 'node', item: 'longitude', value: r.lon, unit: 'degrees' });
  put({ section: 'node', item: 'data through', period: r.through });
  put({ section: 'node', item: 'selected duration', duration_h: dur, unit: 'hours' });

  // The four tiles.
  const range = r.range[d];
  if (range) {
    put({ section: 'tiles', item: 'P50 plan', duration_h: dur, strategy: 'plan', value: r2(range.plan[1]), unit: '$/kW-yr' });
    put({ section: 'tiles', item: 'P90 plan (downside)', duration_h: dur, strategy: 'plan', value: r2(range.plan[0]), unit: '$/kW-yr' });
  }
  const prem = premiumStats(r.premium[d]);
  if (prem.recent !== null) put({ section: 'tiles', item: `premium over hub, mean of last ${prem.recentMonths} months`, duration_h: dur, value: r2(prem.recent), unit: '$/kW-month' });
  const pcts = r.pct[d] ?? {};
  const latest = Object.keys(pcts).map(Number).sort((a, b) => a - b).at(-1);
  if (latest !== undefined) put({ section: 'tiles', item: 'percentile', period: yearTag(latest, r.through), duration_h: dur, value: pcts[String(latest)], unit: 'percentile' });

  // The range, both strategies, every duration the file has.
  for (const dd of DURATIONS) {
    const e = r.range[String(dd)];
    if (!e) continue;
    for (const strategy of ['plan', 'pf'] as const) {
      (['P90 (downside)', 'P50', 'P10 (upside)'] as const).forEach((label, i) => {
        put({ section: 'range', item: label, duration_h: dd, strategy, value: r2(e[strategy][i]), unit: '$/kW-yr' });
        put({ section: 'range', item: label, duration_h: dd, strategy, value: r2(perMonth(e[strategy][i])), unit: '$/kW-month' });
      });
    }
    put({ section: 'range', item: 'months resampled', duration_h: dd, value: e.months, unit: 'months' });
  }

  // Premium by month, every duration.
  for (const dd of DURATIONS) {
    for (const [month, v] of r.premium[String(dd)] ?? []) {
      if (v !== null) put({ section: 'premium over hub', item: 'month', period: month, duration_h: dd, value: r2(v), unit: '$/kW' });
    }
  }
  if (prem.months) put({ section: 'premium over hub', item: 'months above hub', duration_h: dur, value: prem.above, unit: `of ${prem.months} months` });

  // Rank by year, every duration.
  for (const dd of DURATIONS) {
    for (const [year, v] of Object.entries(r.pct[String(dd)] ?? {})) {
      put({ section: 'rank', item: 'percentile', period: yearTag(Number(year), r.through), duration_h: dd, value: v, unit: 'percentile' });
    }
  }

  // The monthly values behind the range.
  for (const [year, byDur] of Object.entries(r.years)) {
    for (const [dd, e] of Object.entries(byDur)) {
      if (!e) continue;
      for (const strategy of ['plan', 'pf'] as const) {
        e[strategy].forEach((v, i) => { if (v !== null) put({ section: 'monthly revenue', item: 'month', period: `${year}-${String(i + 1).padStart(2, '0')}`, duration_h: Number(dd), strategy, value: r2(v), unit: '$/kW' }); });
      }
    }
  }

  // Batteries within the radius.
  if (units) {
    for (const u of units) {
      put({
        section: `batteries within ${miles} miles`, item: u.name, period: null, value: u.mw, unit: 'MW',
        status: `${u.status}${u.ia ? ', interconnection agreement signed' : ''}`, owner: u.owner || null, mwh: u.mwh, miles: Math.round(u.distanceMi * 10) / 10,
        online: u.online, source: `${sourceNames[u.source] ?? u.source}${u.approx ? ', location approximate (county centre)' : ''}`,
      });
    }
  }
  return out;
}
