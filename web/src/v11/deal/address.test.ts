import { describe, expect, it } from 'vitest';
import { BOUNDS, dealHash, paramsHash, readParams } from './address';
import { DEFAULT_DUR, DEFAULT_LOC } from './config';
import { FIN_FIELDS } from '../config/finance';

describe('Deal address', () => {
  it('opens on the defaults when the address names nothing', () => {
    const p = readParams('#/battery/deal');
    expect(p.loc).toBe(DEFAULT_LOC);
    expect(p.rd).toBe(DEFAULT_DUR);
    expect(p.src).toBe('range');
    expect(p.tp).toBeNull();
    expect(p.tt).toBe(FIN_FIELDS.tollTerm.default);
    expect(p.hc).toBe(FIN_FIELDS.haircutPct.default);
    expect(p.sz).toBe('min');
    expect(readParams('#/battery/deal?sz=p90').sz).toBe('p90');
    expect(paramsHash(readParams('#/battery/deal?loc=X&rd=2&sz=p90'))).toBe('#/battery/deal?loc=X&rd=2&sz=p90');
    expect(p.dk).toBeNull();
  });

  it('writes only what differs from the default, always the node and length', () => {
    expect(paramsHash(readParams('#/battery/deal?loc=COYOTE&rd=4'))).toBe('#/battery/deal?loc=COYOTE&rd=4');
    expect(paramsHash(readParams('#/battery/deal?loc=COYOTE&rd=4&tp=9.5&hc=40'))).toBe('#/battery/deal?loc=COYOTE&rd=4&tp=9.5');
  });

  it('round-trips every input', () => {
    const hash = '#/battery/deal?loc=COYOTE&rd=1&src=my&rv=120&tp=7.25&tt=5&ck=250&pk=100&om=12&life=25&ac=20&ay=8&fd=1.5&dc=2&hc=35&dt=1.3&d5=1.5&d9=1.2&tn=12&br=5&st=250&sm=450&itc=40&dr=9&sz=p50&dk=tolled';
    const p = readParams(hash);
    expect(p).toMatchObject({ loc: 'COYOTE', rd: 1, src: 'my', rv: 120, tp: 7.25, tt: 5, ck: 250, pk: 100, om: 12, life: 25, ac: 20, ay: 8, fd: 1.5, dc: 2, hc: 35, dt: 1.3, d5: 1.5, d9: 1.2, tn: 12, br: 5, st: 250, sm: 450, itc: 40, dr: 9, sz: 'p50', dk: 'tolled' });
    expect(readParams(paramsHash(p))).toEqual(p);
  });

  it('keeps "my numbers" revenue only while that source is on', () => {
    expect(paramsHash({ ...readParams('#/battery/deal?loc=X&rv=90'), src: 'range' })).not.toContain('rv=');
  });

  it('pulls an odd or out-of-bounds value back to the default or the nearest bound', () => {
    const p = readParams('#/battery/deal?loc=X&rd=3&hc=500&tn=abc&tt=0&life=99&src=gold&tp=-4&dk=zzz');
    expect(p.rd).toBe(DEFAULT_DUR);
    expect(p.hc).toBe(BOUNDS.hc.max);
    expect(p.tn).toBe(BOUNDS.tn.def);
    expect(p.tt).toBe(BOUNDS.tt.min);
    expect(p.life).toBe(BOUNDS.life.max);
    expect(p.src).toBe('range');
    expect(p.tp).toBe(FIN_FIELDS.tollPrice.min);
    expect(p.dk).toBeNull();
  });

  it('reads an old Economics link: dur of 1, 2 or 4 becomes the length, another length falls back', () => {
    expect(readParams('#/battery/deal?loc=X&dur=4').rd).toBe(4);
    expect(readParams('#/battery/deal?loc=X&dur=3').rd).toBe(DEFAULT_DUR);
    expect(readParams('#/battery/deal?loc=X&rd=1&dur=4').rd).toBe(1);
  });

  it('builds the node report button address', () => {
    expect(dealHash('COYOTE_ESS1', 4)).toBe('#/battery/deal?loc=COYOTE_ESS1&rd=4');
  });
});
