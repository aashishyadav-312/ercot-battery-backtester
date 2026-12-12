import { describe, expect, it } from 'vitest';
import { nearbyUnits } from '../assets/nearby';
import { rowsToCsv } from '../../v6/ui/chartCsv';
import { UNITS, makeReport } from './fixture';
import { CSV_COLUMNS, reportCsvRows } from './csv';

const units = nearbyUnits(UNITS, 31.84, -102.33, 50);
const rows = reportCsvRows({ report: makeReport(), dur: 2, units, miles: 50, sourceNames: { eia860m: 'EIA-860M', 'ercot-gis': 'ERCOT GIS report' } });
const find = (section: string, item?: string) => rows.filter((r) => r.section === section && (item === undefined || r.item === item));

describe('report CSV', () => {
  it('uses one fixed set of columns', () => {
    expect(Object.keys(rows[0])).toEqual([...CSV_COLUMNS]);
    expect(rowsToCsv(rows).split('\n')[0]).toBe(CSV_COLUMNS.join(','));
  });
  it('holds the four tiles', () => {
    expect(find('tiles', 'P50 plan')[0]).toMatchObject({ value: 52.3, unit: '$/kW-yr', duration_h: 2 });
    expect(find('tiles', 'P90 plan (downside)')[0].value).toBe(44.2);
    expect(find('tiles').some((r) => String(r.item).startsWith('premium over hub') && r.unit === '$/kW-month')).toBe(true);
    expect(find('tiles', 'percentile')[0]).toMatchObject({ period: '2026 YTD', value: 93.2 });
  });
  it('holds the range for every length and both strategies', () => {
    expect(find('range', 'P10 (upside)').length).toBe(3 * 2 * 2);
    expect(find('range', 'P50').filter((r) => r.strategy === 'pf' && r.duration_h === 4 && r.unit === '$/kW-yr')[0].value).toBe(100);
  });
  it('holds every month of the premium chart and every rank point', () => {
    expect(find('premium over hub', 'month').filter((r) => r.duration_h === 2)).toHaveLength(35);
    expect(find('rank')).toHaveLength(9);
  });
  it('holds the monthly revenue behind the range, leaving out months that are not complete', () => {
    const plan2026 = find('monthly revenue').filter((r) => r.duration_h === 2 && r.strategy === 'plan' && String(r.period).startsWith('2026'));
    expect(plan2026).toHaveLength(11);
  });
  it('lists the batteries inside the radius with distance, status and the approximate flag', () => {
    const b = find('batteries within 50 miles');
    expect(b.map((r) => r.item)).toEqual(['Coyote Flats BESS', 'Odessa South BESS', 'Goldsmith Storage', '26INR0590', '27INR0088']);
    expect(b[0]).toMatchObject({ value: 150, unit: 'MW', mwh: 300, status: 'operating', source: 'EIA-860M' });
    expect(b[3].status).toBe('queue, interconnection agreement signed');
    expect(String(b[3].source)).toContain('location approximate');
    expect(typeof b[0].miles).toBe('number');
  });
  it('leaves the batteries out when the file is not available', () => {
    expect(reportCsvRows({ report: makeReport(), dur: 2, units: null, miles: 50 }).some((r) => String(r.section).startsWith('batteries'))).toBe(false);
  });
});

