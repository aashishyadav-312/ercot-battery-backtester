import { describe, it, expect } from 'vitest';
import { sumStack, type StackDay } from './ancillary';
const day = (date: string, energy = 1): StackDay => ({date, energy, energy_only: 2,
  REGUP: 1, REGDN: 1, RRS: 1, ECRS: 1, NSPIN: 1, market: 'DA'});
describe('ancillary comparison accounting', () => {
  it('uses the energy-only re-solve rather than the displaced energy component', () => {
    expect(sumStack([day('2025-01-01')], false)).toEqual([2,0,0,0,0,0]);
    expect(sumStack([day('2025-01-01')], true).reduce((a,b) => a+b,0)).toBe(6);
  });
});
