// Battery size for a large load (V10 Step 2). Pure functions; the numbers come in as arguments, costs from config.
//
//   P = max(lmw - fmw, bs x lmw)   when backup is required (bh > 0), else lmw - fmw
//   E = max(P x D_cov, bh x bs x lmw)
//   cost range = E x $/kWh low .. high
//
// D_cov is the event duration that covers `cov` of events over all years on file (`coverDuration` in curtail.ts). E is the
// usable energy the battery can deliver; the round-trip loss is charged on the way in (see `coverage`).
import { LL_COSTS } from '../config/largeload';
import type { CurtailYear } from './curtail';

export interface SizeInputs {
  lmw: number;
  fmw: number;
  /** Backup hours required. 0 means backup is not required. */
  bh: number;
  /** Backup share of load, 0 to 1. */
  bs: number;
  /** Event duration that covers the chosen share of events, hours (from `coverDuration`). */
  coverH: number;
  /** Installed cost range, $/kWh. Default: config. */
  costLowUsdPerKwh?: number;
  costHighUsdPerKwh?: number;
}

export type Binding = 'backup' | 'curtailment' | 'none';

export interface Size {
  /** Battery power and usable energy, MW and MWh. */
  mw: number;
  mwh: number;
  /** Load the battery serves during curtailment, MW (never below zero). */
  curtailedMw: number;
  /** Which rule sets the energy: backup hours, or the event duration. 'none' when there is nothing to cover. */
  energyBinding: Binding;
  /** Which rule sets the power: backup share of load, or load less firm grid. */
  powerBinding: 'backup' | 'curtailment' | 'none';
  /** Hours the battery runs at full power. */
  hoursAtFullPower: number;
  costUsd: { low: number; mid: number; high: number };
}

/** Mean of a range, the "mid" the verdict uses. */
export const mid = (low: number, high: number) => (low + high) / 2;

export function sizeBattery(x: SizeInputs): Size {
  const lmw = Math.max(0, x.lmw);
  const curtailedMw = Math.max(0, lmw - Math.max(0, x.fmw));
  const backup = x.bh > 0;
  const backupMw = backup ? x.bs * lmw : 0;
  const mw = Math.max(curtailedMw, backupMw);
  const curtailMwh = mw * Math.max(0, x.coverH);
  const backupMwh = backup ? x.bh * x.bs * lmw : 0;
  const mwh = Math.max(curtailMwh, backupMwh);
  const lo = x.costLowUsdPerKwh ?? LL_COSTS.battery.lowUsdPerKwh;
  const hi = x.costHighUsdPerKwh ?? LL_COSTS.battery.highUsdPerKwh;
  const usd = (perKwh: number) => mwh * 1000 * perKwh;
  return {
    mw,
    mwh,
    curtailedMw,
    energyBinding: mwh <= 0 ? 'none' : backupMwh > curtailMwh ? 'backup' : 'curtailment',
    powerBinding: mw <= 0 ? 'none' : backupMw > curtailedMw ? 'backup' : 'curtailment',
    hoursAtFullPower: mw > 0 ? mwh / mw : 0,
    costUsd: { low: usd(lo), mid: usd(mid(lo, hi)), high: usd(hi) },
  };
}

/** Reserve floor in MWh: the state of charge the solver keeps outside curtailed intervals (`rf` is a percent, 0 to 100). */
export const reserveFloorMwh = (mwh: number, rfPercent: number) => (mwh * Math.min(100, Math.max(0, rfPercent))) / 100;

/** Same default round-trip efficiency as the Studio and Data Center runs. */
export const DEFAULT_RTE = 0.85;

export interface EventCoverage {
  /** Index into `CurtailYear.events`. */
  index: number;
  /** State of charge as the event starts and ends, MWh. */
  socStartMwh: number;
  socEndMwh: number;
  /** Load energy the battery could not serve in this event, MWh. */
  shortMwh: number;
  covered: boolean;
}

export interface Coverage {
  events: EventCoverage[];
  coveredShare: number;
  /** Total load energy not served from storage in the year, MWh. */
  shortMwh: number;
}

export interface CoverageOptions {
  /** Load less firm grid, MW: what the battery serves in a curtailed interval. */
  curtailedMw: number;
  mw: number;
  mwh: number;
  /** Round-trip efficiency, charged when refilling. Default `DEFAULT_RTE`. */
  rte?: number;
  /** Starting state of charge as a share of E. Default 1 (full). */
  soc0Frac?: number;
  /** Charge power cap, MW. Default the battery power. */
  chargeMw?: number;
}

/**
 * Walk the year: drain by the curtailed load in curtailed intervals, refill (energy x rte) in the others, and report for each event
 * whether the battery served all of it. This is the check behind the animation, a simple rule and not the solver: it does not trade.
 */
export function coverage(year: CurtailYear, o: CoverageOptions): Coverage {
  const dt = year.stepHours;
  const rte = o.rte ?? DEFAULT_RTE;
  const chargeMw = Math.min(o.mw, o.chargeMw ?? o.mw);
  const needPerStep = o.curtailedMw * dt;
  let soc = Math.min(o.mwh, Math.max(0, (o.soc0Frac ?? 1) * o.mwh));
  const out: EventCoverage[] = [];
  let ev = 0;
  let evState: { short: number; start: number } | null = null;
  let shortTotal = 0;
  const events = year.events;
  for (let i = 0; i < year.flags.length; i++) {
    const e = events[ev];
    if (e && i === e.startIdx) evState = { short: 0, start: soc };
    if (year.flags[i]) {
      const served = Math.min(soc, needPerStep, o.mw * dt);
      soc -= served;
      const miss = needPerStep - served;
      if (evState) evState.short += miss;
      shortTotal += miss;
    } else {
      soc = Math.min(o.mwh, soc + chargeMw * dt * rte);
    }
    if (e && evState && i === e.endIdx - 1) {
      out.push({ index: ev, socStartMwh: evState.start, socEndMwh: soc, shortMwh: evState.short, covered: evState.short <= 1e-9 });
      ev++;
      evState = null;
    }
  }
  const covered = out.filter((e) => e.covered).length;
  return { events: out, coveredShare: out.length ? covered / out.length : 1, shortMwh: shortTotal };
}
