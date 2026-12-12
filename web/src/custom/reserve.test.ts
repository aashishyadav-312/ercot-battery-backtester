/// <reference types="node" />
// V10 Step 1: reserve floor and must-serve load in the dispatch LP and the run. Hand-checkable synthetic days,
// then real prices through solveDays and the day detail.
import { readFileSync } from 'node:fs';
import highsLoader, { type Highs } from 'highs';
import { beforeAll, describe, expect, it } from 'vitest';
import { floorSchedule, optimizeDay, startCharge } from './dispatch';
import { centralMidnight, parsePriceFile, type PriceFile } from './prices';
import { runCustom, solveDays, summarizeRun, type CustomParams, type DaySupport } from './runner';
import { solveDayDetail } from '../v6/solve/day';

let highs: Highs;
beforeAll(async () => {
  highs = await highsLoader();
});

const wave = Array.from({ length: 96 }, (_, t) => 50 + 40 * Math.sin((t / 96) * 4 * Math.PI));
const RTE = 0.85;
const ETA = Math.sqrt(RTE);

describe('without the new inputs, nothing changes', () => {
  it('gives the same result for no extras, empty extras, floor 0 and a load of 0 MW', () => {
    for (const soc0 of [0, 0.5]) {
      const base = optimizeDay(highs, wave, 0.25, 50, 100, RTE, 5, soc0);
      expect(optimizeDay(highs, wave, 0.25, 50, 100, RTE, 5, soc0, {})).toEqual(base);
      expect(optimizeDay(highs, wave, 0.25, 50, 100, RTE, 5, soc0, { socMinMwh: 0 })).toEqual(base);
      expect(optimizeDay(highs, wave, 0.25, 50, 100, RTE, 5, soc0, { socMinMwh: new Array(96).fill(0), mustServeMw: new Array(96).fill(0) })).toEqual(base);
    }
  });

  it('still matches Python on the two-block day', () => {
    const prices = [...new Array(48).fill(10), ...new Array(48).fill(100)];
    const r = optimizeDay(highs, prices, 0.25, 100, 200, 0.85, 0, 0, { socMinMwh: 0 });
    expect(r.revenue).toBeCloseTo(16269.784336399216, 6);
    expect(r.servedMwh).toBeUndefined();
  });
});

describe('reserve floor', () => {
  it('keeps state of charge at or above the floor in every interval, and never earns more than without it', () => {
    const base = optimizeDay(highs, wave, 0.25, 50, 100, RTE, 5, 0);
    const r = optimizeDay(highs, wave, 0.25, 50, 100, RTE, 5, 0, { socMinMwh: 40 });
    for (const s of r.soc) expect(s).toBeGreaterThanOrEqual(40 - 1e-6);
    expect(r.soc[95]).toBeCloseTo(40, 6); // starts and ends at the floor
    expect(r.revenue).toBeLessThanOrEqual(base.revenue + 1e-6);
    expect(r.revenue).toBeGreaterThan(0);
    // A full floor leaves nothing to trade.
    const full = optimizeDay(highs, wave, 0.25, 50, 100, RTE, 5, 0, { socMinMwh: 100 });
    expect(full.energyDischargedMwh).toBeCloseTo(0, 6);
  });

  it('takes a floor per interval', () => {
    const floor = Array.from({ length: 96 }, (_, t) => (t < 48 ? 10 : 70));
    const r = optimizeDay(highs, wave, 0.25, 50, 100, RTE, 5, 0, { socMinMwh: floor });
    for (let t = 0; t < 96; t++) expect(r.soc[t]).toBeGreaterThanOrEqual(floor[t] - 1e-6);
    expect(startCharge(0, floor)).toBe(70);
  });

  it('rejects a floor above the energy, or of the wrong length', () => {
    expect(() => optimizeDay(highs, wave, 0.25, 50, 100, RTE, 5, 0, { socMinMwh: 120 })).toThrow('between 0 and the energy');
    expect(() => optimizeDay(highs, wave, 0.25, 50, 100, RTE, 5, 0, { socMinMwh: [1, 2] })).toThrow('one value per interval');
  });
});

describe('must-serve load', () => {
  // Cheap overnight, an event from 17:00 to 18:30 (intervals 68 to 73, six of them) for 20 MW.
  const prices = Array.from({ length: 96 }, (_, t) => (t < 24 ? 10 : 60));
  const serve = Array.from({ length: 96 }, (_, t) => (t >= 68 && t <= 73 ? 20 : 0));

  it('discharges the load from storage, never charges during the event, and does not count it as a sale', () => {
    const r = optimizeDay(highs, prices, 0.25, 50, 100, RTE, 0, 0, { mustServeMw: serve });
    for (let t = 68; t <= 73; t++) {
      expect(r.discharge[t]).toBeGreaterThanOrEqual(20 - 1e-6);
      expect(r.charge[t]).toBe(0);
      expect(r.servedMw![t]).toBeCloseTo(20, 6);
    }
    // Hand check: 6 intervals x 20 MW x 0.25 h = 30 MWh served, nothing short.
    expect(r.servedMwh).toBeCloseTo(30, 6);
    expect(r.shortMwh).toBeCloseTo(0, 6);
    // The same day without the load earns at least what this one does (served energy is not revenue).
    const free = optimizeDay(highs, prices, 0.25, 50, 100, RTE, 0, 0);
    expect(r.revenue).toBeLessThanOrEqual(free.revenue + 1e-6);
    // Revenue is sales only: price x (discharge - served - charge).
    let sales = 0;
    for (let t = 0; t < 96; t++) sales += prices[t] * (r.discharge[t] - r.servedMw![t] - r.charge[t]) * 0.25;
    expect(r.revenue).toBeCloseTo(sales, 6);
    // Energy balance: the battery ends the day at its start charge.
    expect(r.soc[95]).toBeCloseTo(0, 5);
  });

  it('serves the load first even when selling would pay more', () => {
    // 100 MWh of storage holds 100 x eta = 92 MWh of output. The event needs 30; the price during it is lowest of the day.
    const p = Array.from({ length: 96 }, (_, t) => (t >= 68 && t <= 73 ? 5 : 80));
    const r = optimizeDay(highs, p, 0.25, 50, 100, RTE, 0, 0.5, { mustServeMw: serve });
    expect(r.shortMwh).toBeCloseTo(0, 6);
    for (let t = 68; t <= 73; t++) expect(r.discharge[t]).toBeGreaterThanOrEqual(20 - 1e-6);
  });

  it('reports what the battery cannot cover instead of failing the day', () => {
    // 10 MWh of storage, full at the start, carries 10 x eta of a 40 MWh event (8 intervals x 20 MW).
    const long = Array.from({ length: 96 }, (_, t) => (t >= 60 && t <= 67 ? 20 : 0));
    const r = optimizeDay(highs, new Array(96).fill(30), 0.25, 50, 10, RTE, 0, 1, { mustServeMw: long });
    expect(r.servedMwh).toBeCloseTo(10 * ETA, 4);
    expect(r.shortMwh).toBeCloseTo(40 - 10 * ETA, 4);
    for (let t = 60; t <= 67; t++) expect(r.charge[t]).toBe(0);
  });

  it('a day that ends in the event ends only as full as it can have recharged', () => {
    const late = Array.from({ length: 96 }, (_, t) => (t >= 90 ? 20 : 0)); // last 1.5 h
    const r = optimizeDay(highs, new Array(96).fill(30), 0.25, 50, 100, RTE, 0, 0.5, { mustServeMw: late });
    expect(r.shortMwh).toBeCloseTo(0, 6);
    expect(r.soc[95]).toBeLessThan(50 - 1);
  });

  it('rejects a load above the battery power', () => {
    expect(() => optimizeDay(highs, wave, 0.25, 50, 100, RTE, 5, 0, { mustServeMw: new Array(96).fill(60) })).toThrow('between 0 and the power');
  });
});

describe('floor with a load', () => {
  it('lifts the floor in the event and lets it recover only as fast as the battery can charge', () => {
    const serve = Array.from({ length: 12 }, (_, t) => (t >= 2 && t <= 3 ? 10 : 0));
    // P = 40, eta = 0.92195, dt = 0.25: gain per interval 9.2195 MWh.
    const f = floorSchedule(30, serve, 40, RTE, 0.25);
    expect(Array.from(f.slice(0, 4))).toEqual([30, 30, 0, 0]);
    expect(f[4]).toBeCloseTo(9.2195, 3);
    expect(f[5]).toBeCloseTo(18.439, 2);
    expect(f[6]).toBeCloseTo(27.6585, 2);
    expect(f[7]).toBe(30);
    expect(f[11]).toBe(30);
  });

  it('a floor and a load together: floor held outside the event, load served, nothing short', () => {
    const prices = Array.from({ length: 96 }, (_, t) => (t < 24 ? 10 : 60));
    const serve = Array.from({ length: 96 }, (_, t) => (t >= 68 && t <= 73 ? 20 : 0));
    const floor = floorSchedule(30, serve, 50, RTE, 0.25);
    const r = optimizeDay(highs, prices, 0.25, 50, 100, RTE, 0, 0, { socMinMwh: floor, mustServeMw: serve });
    expect(r.shortMwh).toBeCloseTo(0, 6);
    for (let t = 0; t < 96; t++) expect(r.soc[t]).toBeGreaterThanOrEqual(floor[t] - 1e-6);
    expect(r.soc[67]).toBeGreaterThanOrEqual(30 - 1e-6);
  });
});

describe('run on real prices', () => {
  let file: PriceFile;
  const P: CustomParams = { location: 'HB_HOUSTON', startDate: '2025-07-14', endDate: '2025-07-16', powerMw: 100, durationH: 2, rte: RTE, degCost: 10, soc0Frac: 0 };
  const mid = centralMidnight('2025-07-15');
  const event: [number, number] = [mid + 18 * 3_600_000, mid + 19.5 * 3_600_000]; // 6 intervals, local evening
  const E = P.powerMw * P.durationH;

  beforeAll(async () => {
    file = await parsePriceFile(readFileSync(new URL('../../../results/prices/HB_HOUSTON_2025.ebp', import.meta.url)));
  });

  it('no support, empty support and floor 0 all equal the base run exactly', () => {
    const base = runCustom(highs, [file], P);
    for (const support of [undefined, {}, { reserve: { floorFrac: 0 } }] as (DaySupport | undefined)[]) {
      expect(summarizeRun(P, [solveDays(highs, [file], P, { support })])).toEqual(base);
    }
  });

  it('a reserve floor holds in every interval of the day detail, and earns less', () => {
    const base = solveDayDetail(highs, [file], P, '2025-07-15');
    const d = solveDayDetail(highs, [file], P, '2025-07-15', undefined, { reserve: { floorFrac: 0.25 } });
    expect(d.socStartMwh).toBeCloseTo(0.25 * E, 9);
    for (const x of d.intervals) expect(x.socMwh).toBeGreaterThanOrEqual(0.25 * E - 1e-6);
    for (const x of d.plan!) expect(x.socMwh).toBeGreaterThanOrEqual(0.25 * E - 1e-6);
    expect(d.totals.pf).toBeLessThanOrEqual(base.totals.pf + 1e-6);
    expect(d.intervals.reduce((s, x) => s + x.revenue, 0)).toBeCloseTo(d.totals.pf, 6);
  });

  it('a load in one event: the day serves it, the other days are untouched', () => {
    const support: DaySupport = { mustServe: { mw: 60, windows: [event] } };
    const base = runCustom(highs, [file], P);
    const run = summarizeRun(P, [solveDays(highs, [file], P, { support })]);
    expect(run.days).toHaveLength(3);
    // 6 intervals x 60 MW x 0.25 h = 90 MWh needs 90 / 0.922 = 97.6 MWh of the 200 MWh battery: covered.
    const day = run.days.find((x) => x.date === '2025-07-15')!;
    expect(day.servedMwh).toBeCloseTo(90, 6);
    expect(day.shortMwh).toBeCloseTo(0, 6);
    for (const other of ['2025-07-14', '2025-07-16']) {
      expect(run.days.find((x) => x.date === other)).toEqual(base.days.find((x) => x.date === other)); // a day with no event has no served fields
    }
    const d = solveDayDetail(highs, [file], P, '2025-07-15', undefined, support);
    const inEvent = d.intervals.filter((x) => x.t >= event[0] && x.t < event[1]);
    expect(inEvent).toHaveLength(6);
    for (const x of inEvent) {
      expect(x.serveMw).toBeCloseTo(60, 6);
      expect(x.shortMw).toBeCloseTo(0, 6);
      expect(x.chargeMw).toBe(0);
    }
    expect(d.intervals.reduce((s, x) => s + x.revenue, 0)).toBeCloseTo(d.totals.pf, 6);
  }, 60_000);

  it('with a floor and a load, the floor holds outside the event and the day still solves', () => {
    const support: DaySupport = { reserve: { floorFrac: 0.5 }, mustServe: { mw: 60, windows: [event] } };
    const d = solveDayDetail(highs, [file], P, '2025-07-15', undefined, support);
    for (const x of d.intervals) {
      if (x.t < event[0]) expect(x.socMwh).toBeGreaterThanOrEqual(0.5 * E - 1e-6);
      expect(x.shortMw).toBeCloseTo(0, 6);
    }
  }, 60_000);
});
