import { describe, expect, it } from 'vitest';
import { OwnPricesError, buildOwnFile, ownRowsText, parseOwnCsv, templateRows, yearFor } from './ownCsv';
import { centralMidnight } from '../../custom/prices';

const csv = (n: number, header = '', f = (i: number) => String(i % 50)) => (header ? `${header}\n` : '') + Array.from({ length: n }, (_, i) => f(i)).join('\n');
const fail = (text: string) => { try { parseOwnCsv(text); } catch (e) { return e as OwnPricesError; } throw new Error('did not throw'); };

describe('reading a price CSV', () => {
  it.each([
    [8760, 'hourly', false],
    [8784, 'hourly', true],
    [35040, 'quarter', false],
    [35136, 'quarter', true],
  ] as const)('accepts %i rows as %s', (n, step, leap) => {
    const p = parseOwnCsv(csv(n));
    expect(p).toMatchObject({ step, leap, header: false });
    expect(p.prices).toHaveLength(n);
  });

  it('skips a header, a trailing blank line, Windows line ends and a byte-order mark', () => {
    const p = parseOwnCsv('﻿price_usd_per_mwh\r\n' + csv(8760).replace(/\n/g, '\r\n') + '\r\n\r\n');
    expect(p.header).toBe(true);
    expect(p.prices).toHaveLength(8760);
    expect(p.prices[1]).toBe(1);
  });

  it('accepts negative and decimal prices', () => {
    expect(parseOwnCsv(csv(8760, '', (i) => (i % 2 ? '-12.5' : '31.25'))).prices.slice(0, 2)).toEqual([31.25, -12.5]);
  });

  it('says how many rows it found when the count is wrong, and which counts are accepted', () => {
    const e = fail(csv(100));
    expect(e).toBeInstanceOf(OwnPricesError);
    expect(e.message).toContain('Found 100 price rows');
    expect(e.message).toContain(ownRowsText());
  });

  it('names the row of the first value that is not a number', () => {
    expect(fail(csv(8760, 'price', (i) => (i === 4 ? 'abc' : '10'))).message).toMatch(/^Row 6 is not a number: "abc"/);
    expect(fail(csv(8760, '', (i) => (i === 2 ? '' : '10'))).message).toMatch(/^Row 3 is not a number/);
  });

  it('refuses a second column and an empty file', () => {
    expect(fail('1,2\n3,4').message).toBe('Row 1 has more than one column. Use one price per row.');
    expect(fail('').message).toBe('The file is empty.');
  });
});

describe('the price file built from an upload', () => {
  it('holds hourly input flat across each hour and uses the hours themselves for day ahead', () => {
    const f = buildOwnFile(parseOwnCsv(csv(8760, '', (i) => String(i))), 2025);
    expect(f.rt.price).toHaveLength(8760 * 4);
    expect(f.da.price).toHaveLength(8760);
    expect([...f.rt.price.slice(40, 44)]).toEqual([10, 10, 10, 10]);
    expect(f.da.price[10]).toBe(10);
    expect(f.rt.stepMs).toBe(15 * 60_000);
    expect(f.da.stepMs).toBe(60 * 60_000);
    expect(f.header).toMatchObject({ year: 2025, rt: { step_minutes: 15, count: 35040 }, da: { step_minutes: 60, count: 8760 } });
  });

  it('uses quarter-hour input as it is and makes day ahead the hourly mean', () => {
    const f = buildOwnFile(parseOwnCsv(csv(35040, '', (i) => String(i % 4 === 0 ? 40 : 0))), 2025);
    expect(f.rt.price).toHaveLength(35040);
    expect(f.rt.price[4]).toBe(40);
    expect(f.rt.price[5]).toBe(0);
    expect(f.da.price[3]).toBe(10);
  });

  it('starts at January 1, 00:00 Central, and a leap year has its extra day', () => {
    const f = buildOwnFile(parseOwnCsv(csv(8784)), 2024);
    expect(f.rt.startMs).toBe(centralMidnight('2024-01-01'));
    expect(f.header.da.start_utc).toBe(new Date(centralMidnight('2024-01-01')).toISOString());
    expect(f.da.price).toHaveLength(8784);
  });

  it('keeps the asked-for year when its length fits and otherwise takes the nearest earlier one', () => {
    expect(yearFor(false, 2025)).toBe(2025);
    expect(yearFor(true, 2025)).toBe(2024);
    expect(yearFor(true, 2024)).toBe(2024);
    expect(yearFor(false, 2024)).toBe(2023);
  });

  it('writes a template that reads back with the right count', () => {
    const t = templateRows(2024);
    expect(t.rows).toHaveLength(8784);
    expect(parseOwnCsv([t.headers[0], ...t.rows.map((r) => r[0])].join('\n')).leap).toBe(true);
    expect(templateRows(2025).rows).toHaveLength(8760);
  });
});
