import { describe, expect, it } from 'vitest';
import { CONSTRAINTS_2026, INDEX, NODES_2026, PROJECTS } from './fixture';
import { dateView, isPartialMonth, lineOrInterface, lineText, longMonth, monthsOf, nodesFor, parseConstraints, parseIndex, parseNodes, parseProjects, peakMonth, projectsFor, rankByMonth, reliefValue, signedMwh, strength, yearStats } from './model';

describe('parsers', () => {
  it('reads the index and drops bad years', () => {
    expect(parseIndex(INDEX)).toEqual({ years: [2025, 2026], through: '2026-12-12', projectsAsOf: '2026-10-01' });
    expect(parseIndex({ years: [2026, 'x', 1999, 2026, 2025] })?.years).toEqual([2025, 2026]);
    expect(parseIndex({ years: [] })).toBeNull();
    expect(parseIndex(null)).toBeNull();
  });
  it('reads constraints, sorts by hours in the year and fills gaps', () => {
    const f = parseConstraints(CONSTRAINTS_2026)!;
    expect(f.constraints.map((c) => c.id)).toEqual(['NELRIO', 'HMLTN', 'WESTEX']);
    const odd = parseConstraints({ year: 2026, constraints: [{ id: 'X', hours: [1, 2] }, { nothing: true }, 5] })!;
    expect(odd.constraints).toHaveLength(1);
    expect(odd.constraints[0].hours).toEqual([1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(odd.constraints[0].hoursYear).toBe(3);
    expect(parseConstraints({ year: 'x', constraints: [] })).toBeNull();
  });
  it('reads node associations, strongest first, and skips junk', () => {
    const f = parseNodes(NODES_2026)!;
    expect(f.nodes.COYOTE_ESS1.map((a) => a.c)).toEqual(['WESTEX', 'NELRIO']);
    const odd = parseNodes({ year: 2026, nodes: { A: [{ c: 'X', contribution: -1 }, { c: 'Y', contribution: 5 }, { c: 'Z' }], B: 'nope', C: [] } })!;
    expect(Object.keys(odd.nodes)).toEqual(['A']);
    expect(odd.nodes.A.map((a) => a.c)).toEqual(['Y', 'X']);
  });
  it('reads projects with their matches', () => {
    const p = parseProjects(PROJECTS)!;
    expect(p).toHaveLength(5);
    expect(p[4].inService).toBeNull();
    expect(parseProjects({ projects: [{ id: 7, title: '', matched: [{ c: 'A', kind: 'weird' }, { c: 'B', kind: 'element' }] }] })![0].matched).toEqual([{ c: 'B', kind: 'element' }]);
    expect(parseProjects({})).toBeNull();
  });
});

describe('shaping', () => {
  const f = parseConstraints(CONSTRAINTS_2026)!;
  it('ranks one month by hours and leaves out constraints that did not bind', () => {
    expect(rankByMonth(f, 0).map((c) => c.id)).toEqual(['NELRIO', 'HMLTN', 'WESTEX']);
    expect(rankByMonth(f, 1).map((c) => c.id)).toEqual(['NELRIO', 'HMLTN']);
    expect(rankByMonth(f, 8).map((c) => c.id)).toEqual(['NELRIO', 'HMLTN', 'WESTEX']);
    expect(rankByMonth(f, 3).map((c) => c.id)).toEqual(['NELRIO', 'HMLTN', 'WESTEX']);
  });
  it('knows how strongly a constraint binds in a month', () => {
    const w = f.constraints.find((c) => c.id === 'WESTEX')!;
    expect(strength(w, 8)).toBe(1);
    expect(strength(w, 4)).toBeCloseTo(10 / 60);
    expect(strength(w, 2)).toBe(0);
    expect(peakMonth(w)).toBe(8);
  });
  it('finds the nodes tied to a constraint, strongest first', () => {
    expect(nodesFor(parseNodes(NODES_2026)!, 'WESTEX')).toEqual([{ code: 'COYOTE_ESS1', contribution: 3.4 }, { code: 'OTHER_NODE', contribution: 1.2 }]);
    expect(nodesFor(parseNodes(NODES_2026)!, 'NELRIO').map((n) => n.code)).toEqual(['SOUTH_NODE', 'COYOTE_ESS1']);
  });
  it('summarises the year', () => {
    const s = yearStats(f);
    expect(s.count).toBe(3);
    expect(s.top?.id).toBe('NELRIO');
    // NELRIO: sum of (20+i) x (100+10i) over Jan to Nov (December has no price) = 42,350 $/MW; WESTEX 150+0+0+2,200+120+4,200 = 6,670.
    expect(s.mostValue?.c.id).toBe('NELRIO');
    expect(s.mostValue?.value).toBe(42350);
    const w = f.constraints.find((c) => c.id === 'WESTEX')!;
    expect(reliefValue(w)).toBe(6670);
    // A cap hit of a few minutes does not top the tile: $4,500 for 0.1 hour is worth $450 per MW.
    const spike = { ...w, id: 'SPIKE', hours: [0.1, ...Array(11).fill(0)], meanShadow: [4500, ...Array(11).fill(null)] };
    expect(yearStats({ year: 2026, constraints: [...f.constraints, spike] }).mostValue?.c.id).toBe('NELRIO');
  });
  it('lists the months a year has data for', () => {
    expect(monthsOf(2026, '2026-12-12')).toHaveLength(12);
    expect(monthsOf(2026, '2026-03-02')).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(monthsOf(2025, '2026-03-02')).toHaveLength(12);
    expect(monthsOf(2027, '2026-03-02')).toEqual([]);
  });
  it('writes lines and signed money', () => {
    expect(lineText({ monitored: 'NELRIO_RIOHONDO', kv: 138 })).toBe('NELRIO to RIOHONDO, 138 kV');
    expect(lineText({ monitored: '', kv: null })).toBeNull();
    expect(signedMwh(3.456)).toBe('+$3.46');
    expect(signedMwh(-0.8)).toBe('-$0.80');
    expect(longMonth('2027-05-01')).toBe('May 2027');
    expect(lineOrInterface({ monitored: '', kv: null, interface: true })).toBe('An interface: several lines under one limit');
    expect(lineOrInterface({ monitored: '', kv: null, interface: false })).toBe('Line not named in the ERCOT data');
  });
  it('knows a part month', () => {
    expect(isPartialMonth('2026-12', '2026-12-12')).toBe(true);
    expect(isPartialMonth('2026-12', '2026-12-31')).toBe(false);
    expect(isPartialMonth('2026-11', '2026-12-12')).toBe(false);
    expect(isPartialMonth('2026-12', null)).toBe(false);
  });
});

describe('projects', () => {
  const projects = parseProjects(PROJECTS)!;
  it('orders matches: named elements first, then county, soonest date first, no date last', () => {
    const rows = projectsFor(projects, 'NELRIO');
    expect(rows.map((r) => r.project.id)).toEqual(['1', '3', '2', '5']);
    expect(rows.map((r) => r.kind)).toEqual(['element', 'county', 'county', 'county']);
    expect(projectsFor(projects, 'NOPE')).toEqual([]);
  });
  it('says "date passed, not confirmed" for a planned project whose date is behind the report', () => {
    const [one, two, three, , five] = ['1', '2', '3', '4', '5'].map((id) => projects.find((p) => p.id === id)!);
    expect(dateView(one, '2026-10-01')).toEqual({ text: 'Expected May 2027', passed: false });
    expect(dateView(two, '2026-10-01')).toEqual({ text: 'Mar 2026, date passed, not confirmed', passed: true });
    expect(dateView(three, '2026-10-01')).toEqual({ text: 'In service Jan 2026', passed: false });
    expect(dateView(five, '2026-10-01')).toEqual({ text: 'no date given', passed: false });
    // no flag, but the date is before the report's month
    expect(dateView({ inService: '2026-06-01', datePassed: false, sheet: 'Planned' }, '2026-10-01').passed).toBe(true);
    // the same month as the report is not passed
    expect(dateView({ inService: '2026-10-01', datePassed: false, sheet: 'Planned' }, '2026-10-01').passed).toBe(false);
  });
});
