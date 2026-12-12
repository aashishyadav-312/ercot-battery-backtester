import { describe, expect, it } from 'vitest';
import { hasIncoming, newCodes, parseIncoming, watchHash } from './address';
import { MAX_NODES } from './store';

describe('watch address', () => {
  it('reads n and a, drops bad codes and repeats', () => {
    expect(parseIncoming('n=A_RN,B_RN,A_RN,bad%20code,&a=X1,../y')).toEqual({ nodes: ['A_RN', 'B_RN'], assets: ['X1'] });
    expect(parseIncoming('')).toEqual({ nodes: [], assets: [] });
    expect(parseIncoming(`n=${Array.from({ length: 90 }, (_, i) => `N${i}`).join(',')}`).nodes).toHaveLength(MAX_NODES);
  });
  it('builds the address a list is shared by, and reads it back', () => {
    const s = { nodes: ['A_RN', 'B_RN'], assets: ['X1'] };
    expect(watchHash(s)).toBe('#/watch?n=A_RN,B_RN&a=X1');
    expect(watchHash({ nodes: [], assets: [] })).toBe('#/watch');
    expect(parseIncoming(watchHash(s).split('?')[1])).toEqual(s);
  });
  it('tells what an address adds', () => {
    const add = newCodes({ nodes: ['A_RN'], assets: [] }, { nodes: ['A_RN', 'B_RN'], assets: ['X1'] });
    expect(add).toEqual({ nodes: ['B_RN'], assets: ['X1'] });
    expect(hasIncoming(add)).toBe(true);
    expect(hasIncoming(newCodes({ nodes: ['A_RN'], assets: [] }, { nodes: ['A_RN'], assets: [] }))).toBe(false);
  });
});
