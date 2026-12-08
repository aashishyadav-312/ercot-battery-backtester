// Reading a visitor's own price curve (v6 Step 8, "Use my prices"). One price per row in $/MWh, with or without a header, either
// hourly (8,760 or 8,784 rows) or every quarter hour (35,040 or 35,136 rows), the first row being January 1, 00:00 Central.
// The result is an in-memory price file like the ones in data/prices. Pure functions; the page only draws them.
import { centralMidnight, type PriceFile } from '../../custom/prices';
import { OWN_CODE } from '../prices/own';

export type OwnStep = 'hourly' | 'quarter';

/** Row counts that are accepted, with the year length each one means. */
export const OWN_ROWS = { hourly: { normal: 8760, leap: 8784 }, quarter: { normal: 35040, leap: 35136 } } as const;

export class OwnPricesError extends Error {}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const fmt = (n: number) => n.toLocaleString('en-US');

export const ownRowsText = () =>
  `${fmt(OWN_ROWS.hourly.normal)} or ${fmt(OWN_ROWS.hourly.leap)} hourly rows, or ${fmt(OWN_ROWS.quarter.normal)} or ${fmt(OWN_ROWS.quarter.leap)} quarter-hour rows`;

export interface OwnParsed {
  prices: number[];
  step: OwnStep;
  leap: boolean;
  /** True when the first row was a header and was skipped. */
  header: boolean;
}

/** Read the CSV text. Throws OwnPricesError with a message for the visitor. */
export function parseOwnCsv(text: string): OwnParsed {
  const lines = text.replace(/^﻿/, '').split(/\r\n|\n|\r/);
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  if (!lines.length) throw new OwnPricesError('The file is empty.');
  const prices: number[] = [];
  let header = false;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim().replace(/^"(.*)"$/, '$1').trim();
    if (/[,;\t]/.test(raw)) throw new OwnPricesError(`Row ${i + 1} has more than one column. Use one price per row.`);
    const v = raw === '' ? NaN : Number(raw);
    if (!Number.isFinite(v)) {
      if (i === 0) { header = true; continue; } // a first row that is not a number is a header
      throw new OwnPricesError(`Row ${i + 1} is not a number: "${raw.slice(0, 20)}". Use plain numbers in $/MWh, one per row.`);
    }
    prices.push(v);
  }
  const n = prices.length;
  const { hourly: h, quarter: q } = OWN_ROWS;
  if (n === h.normal || n === h.leap) return { prices, step: 'hourly', leap: n === h.leap, header };
  if (n === q.normal || n === q.leap) return { prices, step: 'quarter', leap: n === q.leap, header };
  throw new OwnPricesError(`Found ${fmt(n)} price rows. Expected ${ownRowsText()}, starting January 1 at 00:00 Central.`);
}

/** The year to hold the file under: the one asked for when its length matches, else the nearest earlier year that matches. */
export function yearFor(leap: boolean, preferred: number): number {
  let y = preferred;
  while (isLeap(y) !== leap) y--;
  return y;
}

const mean = (xs: number[], from: number, n: number) => {
  let s = 0;
  for (let i = from; i < from + n; i++) s += xs[i];
  return s / n;
};

/**
 * The price file for an upload. Real time runs every 15 minutes: hourly input is held flat across each hour, quarter-hour input is
 * used as it is. Day ahead is hourly: the upload itself when hourly, the mean of each hour's four rows when quarter-hour.
 */
export function buildOwnFile(parsed: OwnParsed, year: number): PriceFile {
  const hours = parsed.step === 'hourly' ? parsed.prices.length : parsed.prices.length / 4;
  const rt = new Float64Array(hours * 4);
  const da = new Float64Array(hours);
  if (parsed.step === 'hourly') {
    for (let h = 0; h < hours; h++) {
      da[h] = parsed.prices[h];
      for (let k = 0; k < 4; k++) rt[h * 4 + k] = parsed.prices[h];
    }
  } else {
    for (let i = 0; i < rt.length; i++) rt[i] = parsed.prices[i];
    for (let h = 0; h < hours; h++) da[h] = mean(parsed.prices, h * 4, 4);
  }
  const startMs = centralMidnight(`${year}-01-01`);
  const start_utc = new Date(startMs).toISOString();
  return {
    header: {
      format: 'EBP1', location: OWN_CODE, year,
      rt: { start_utc, step_minutes: 15, count: rt.length },
      da: { start_utc, step_minutes: 60, count: da.length },
      sources: { rt: 'uploaded by the visitor', da: 'hourly mean of the upload' },
    },
    rt: { startMs, stepMs: 15 * 60_000, price: rt },
    da: { startMs, stepMs: 60 * 60_000, price: da },
  };
}

/** Header plus one zero per hour of the year: a file to fill in. */
export function templateRows(year: number): { headers: string[]; rows: number[][] } {
  const n = isLeap(year) ? OWN_ROWS.hourly.leap : OWN_ROWS.hourly.normal;
  return { headers: ['price_usd_per_mwh'], rows: Array.from({ length: n }, () => [0]) };
}
