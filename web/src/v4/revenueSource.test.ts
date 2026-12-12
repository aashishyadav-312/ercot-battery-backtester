import { describe, expect, it } from 'vitest';
import { fixtureFile } from './fixture';
import { parseStackIndex } from './site/stackIndex';
import { AS_UPPER_BOUND_NOTE } from './config';
import {
  carryRevParams, effectiveSource, offeredStack, parseRevHash, parseRevParams, revOptions, revenueOf, sourceDetail, stackModeOf, withRevParams,
  type Offered,
} from './revenueSource';
import { economicsVerdict } from '../data/notes';
import { DEFAULTS, compute } from '../data/economics';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const keys = parseStackIndex(JSON.parse(readFileSync(resolve(process.cwd(), 'fixtures/v4/stack/index.json'), 'utf8')));
const file = fixtureFile(2025, 2, 'foresight');
const stack = offeredStack(keys, file, 2025, 2, 'pf', 'HB_HOUSTON')!;
const offeredAll: Offered = { stack: stack.row, stackMeta: stack.meta };
const offeredNone: Offered = { stack: null, stackMeta: null };
const hash = '#/research/economics?loc=HB_HOUSTON&dur=2&year=2025&deg=10';

describe('stack availability', () => {
  it('maps perfect foresight to the foresight file and the day-ahead plan to the realistic one', () => {
    expect(stackModeOf('pf')).toBe('foresight');
    expect(stackModeOf('da')).toBe('realistic');
  });
  it('is offered only when the index lists it and the file has the node', () => {
    expect(stack.row.total).toBe(file.nodes.HB_HOUSTON.total);
    expect(offeredStack(keys, file, 2025, 2, 'pf', 'NOT_A_NODE')).toBeNull();
    expect(offeredStack(keys, file, 2024, 2, 'pf', 'HB_HOUSTON')).toBeNull(); // 2024 is not in the index
    expect(offeredStack(keys, file, 2025, 2, 'da', 'HB_HOUSTON')).not.toBeNull();
    expect(offeredStack(keys, null, 2025, 2, 'pf', 'HB_HOUSTON')).toBeNull();
    expect(offeredStack(null, file, 2025, 2, 'pf', 'HB_HOUSTON')).toBeNull();
    expect(offeredStack([], file, 2025, 2, 'pf', 'HB_HOUSTON')).toBeNull();
  });
  it('shows the pill only when there is something besides Energy', () => {
    expect(revOptions(offeredNone)).toEqual(['energy']);
    expect(revOptions({ stack: stack.row })).toEqual(['energy', 'stack']);
  });
  it('falls back to Energy when the requested source has no data', () => {
    expect(effectiveSource('stack', offeredNone)).toBe('energy');
    expect(effectiveSource('stack', offeredAll)).toBe('stack');
  });
});

describe('revenue and NPV per source', () => {
  const res = (revenuePerKwYr: number) => ({ durationH: 2, cyclesPerYear: 300, revenuePerKwYr });
  it('uses the energy figure or the stack total', () => {
    expect(revenueOf('energy', 40, offeredAll)).toBe(40);
    expect(revenueOf('stack', 40, offeredAll)).toBe(stack.row.total);
    expect(revenueOf('stack', 40, offeredNone)).toBe(40);
  });
  it('recomputes NPV with each source', () => {
    const npv = (src: 'energy' | 'stack') => compute(DEFAULTS, res(revenueOf(src, 40, offeredAll))).npv;
    expect(npv('stack')).toBeGreaterThan(npv('energy')); // the fixture stack is worth more than its energy part
    expect(npv('stack')).not.toBe(npv('energy'));
  });
  it('describes the stack split and keeps the 2023 upper-bound label', () => {
    const d = sourceDetail('stack', offeredAll, 'pf');
    expect(d.split).toEqual({ energy: stack.row.energy, ancillary: stack.row.total - stack.row.energy });
    expect(d.upperBoundNote).toBeNull();
    const meta2023 = { ...stack.meta, year: 2023 };
    const d23 = sourceDetail('stack', { ...offeredAll, stackMeta: meta2023 }, 'pf');
    expect(d23.upperBoundNote).toBe(AS_UPPER_BOUND_NOTE);
    expect(d23.yearNote).toContain('upper bound');
    const dp = sourceDetail('stack', { ...offeredAll, stackMeta: { ...stack.meta, partialYear: true, monthsCovered: 10 } }, 'pf');
    expect(dp.yearNote).toContain('annualized');
    expect(sourceDetail('energy', offeredAll, 'pf').split).toBeNull();
  });
});

describe('URL', () => {
  it('writes nothing for the defaults, so existing URLs do not change', () => {
    expect(withRevParams(hash, { rev: 'energy', plan: 'pf' })).toBe(hash);
  });
  it('round-trips each source and the plan', () => {
    for (const p of [{ rev: 'stack', plan: 'pf' }, { rev: 'stack', plan: 'da' }, { rev: 'energy', plan: 'da' }] as const) {
      const h = withRevParams(hash, p);
      expect(parseRevHash(h)).toEqual(p);
      expect(h.startsWith(hash)).toBe(true); // the scenario part is untouched
    }
  });
  it('ignores unknown values', () => {
    expect(parseRevParams('rev=banana&src=x')).toEqual({ rev: 'energy', plan: 'pf' });
    expect(parseRevParams('')).toEqual({ rev: 'energy', plan: 'pf' });
  });
  it('keeps the choice when the scenario changes', () => {
    const from = withRevParams(hash, { rev: 'stack', plan: 'da' });
    const to = carryRevParams(from, '#/research/economics?loc=HB_WEST&dur=4&year=2025&deg=10');
    expect(to).toContain('loc=HB_WEST');
    expect(parseRevHash(to)).toEqual({ rev: 'stack', plan: 'da' });
    expect(carryRevParams(hash, '#/x?a=1')).toBe('#/x?a=1');
  });
  it('opens Energy for an old Data Center link, and drops its parameters the next time the choice is written', () => {
    const old = `${hash}&rev=dc&dc=77.5&dcd=2&tcos=12cp`;
    expect(parseRevHash(old)).toEqual({ rev: 'energy', plan: 'pf' });
    expect(withRevParams(old, { rev: 'stack', plan: 'pf' })).toBe(`${hash}&rev=stack`);
  });
});

describe('haircut', () => {
  // Every source goes through the same compute(): year 1 revenue = revenue x (1 - haircut), less O&M.
  it('applies the same way to Energy and Full stack', () => {
    for (const src of ['energy', 'stack'] as const) {
      const revenue = revenueOf(src, 40, offeredAll);
      const flows = compute({ ...DEFAULTS, haircut: 0.25, decline: 0 }, { durationH: 2, cyclesPerYear: 300, revenuePerKwYr: revenue }).cashFlows;
      expect(flows[1] + DEFAULTS.omPerKwYr).toBeCloseTo(revenue * 0.75, 6);
    }
  });
});

describe('verdict', () => {
  const bad = compute({ ...DEFAULTS, costPerKwh: 1000 }, { durationH: 2, cyclesPerYear: 300, revenuePerKwYr: 20 });
  const good = compute({ ...DEFAULTS, costPerKwh: 1 }, { durationH: 2, cyclesPerYear: 300, revenuePerKwYr: 200 });
  it('suggests Full stack only when NPV is negative on Energy and a stack option exists', () => {
    expect(economicsVerdict(bad, { source: 'energy', stackOffered: true })).toContain('Try a lower installed cost or add a tax credit. Full stack revenue is available');
    expect(economicsVerdict(bad, { source: 'energy', stackOffered: false })).not.toContain('Full stack');
    expect(economicsVerdict(bad, { source: 'stack', stackOffered: true })).not.toContain('is available');
    expect(economicsVerdict(good, { source: 'energy', stackOffered: true })).not.toContain('Full stack');
  });
  it('names the source in the sentence', () => {
    expect(economicsVerdict(bad, { source: 'stack' })).toContain('full stack revenue does not pay back');
    expect(economicsVerdict(good, { source: 'stack' })).toContain('full stack revenue pays back');
    expect(economicsVerdict(bad)).toContain('energy arbitrage alone does not pay back'); // unchanged without a context
  });
});
