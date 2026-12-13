// The node report's section "What drives this premium" (v12 Step 4). Developers asking "will this edge last?": the constraints most
// associated with the node's basis, how often each bound by month, and the planned projects that may relieve it. Associated with, never
// caused by: the public data has no shift factors for every node. Data: congestion/ on the shared data (Step 3).
import { useState } from 'react';
import { Skeleton } from '@mantine/core';
import { num } from '../../data/format';
import { FEW_HOURS_CUT, REPORT_ROWS, WORDS } from './config';
import { useConstraints, useCongestionIndex, useNodes, useProjects } from './hooks';
import { lineOrInterface, peakMonth, signedMwh, type Constraint } from './model';
import { ProjectList } from './ProjectList';
import { Sparkline } from './Sparkline';
import classes from './Constraints.module.css';

export const constraintsHash = (id: string, year: number, loc: string): string => `#/market/constraints?${new URLSearchParams({ loc, year: String(year), c: id })}`;

interface Props {
  code: string;
  /** "node", "hub" or "zone": only a node has a premium over its hub. */
  kind: string;
  hub: string | null;
}

export function WhatDrives({ code, kind, hub }: Props) {
  const index = useCongestionIndex();
  const [picked, setPicked] = useState<number | null>(null);
  const head = (sub: string) => (
    <div className={classes.drivesHead}>
      <span className={classes.lab}>Congestion</span>
      <h2 className={classes.h2}>What drives this premium</h2>
      <p className={classes.sub}>{sub}</p>
    </div>
  );
  const shell = (children: React.ReactNode, sub = `The transmission constraints that bound when ${code} priced away from ${hub && hub !== code ? hub : 'its hub'}, and the projects that may relieve them.`) => (
    <section className={classes.drives} aria-label="What drives this premium" data-testid="what-drives">
      {head(sub)}
      {children}
    </section>
  );
  if (kind !== 'node') {
    return shell(<p className={classes.none} data-testid="drives-hub">{code} is the price a node&apos;s premium is measured against, so no constraint is associated with it here. Open a node&apos;s report to see the constraints associated with its premium.</p>, 'Which constraints are tied to a node’s premium over its hub.');
  }
  if (index.status === 'loading' || index.status === 'idle') return shell(<Skeleton h={120} radius="lg" aria-busy="true" />);
  if (index.status === 'missing') return shell(<p className={classes.none} data-testid="drives-missing">Constraint data is not published yet, so this section is empty. The rest of the report does not depend on it.</p>);
  const years = index.data.years;
  const year = picked !== null && years.includes(picked) ? picked : years[years.length - 1];
  return shell(<Drives code={code} year={year} years={years} onYear={setPicked} projectsAsOf={index.data.projectsAsOf} />);
}

function Drives({ code, year, years, onYear, projectsAsOf }: { code: string; year: number; years: number[]; onYear: (y: number) => void; projectsAsOf: string | null }) {
  const nodes = useNodes(year);
  const file = useConstraints(year);
  const projects = useProjects();
  const loading = nodes.status === 'loading' || file.status === 'loading' || nodes.status === 'idle' || file.status === 'idle';
  const byId = new Map<string, Constraint>((file.status === 'ready' ? file.data.constraints : []).map((c) => [c.id, c]));
  const rows = nodes.status === 'ready' ? (nodes.data.nodes[code] ?? []).filter((a) => byId.has(a.c)).slice(0, REPORT_ROWS) : [];
  return (
    <>
      {years.length > 1 && (
        <div role="group" aria-label="Year" className={classes.years}>
          {years.map((y) => <button key={y} type="button" className={classes.pill} aria-pressed={y === year} onClick={() => onYear(y)}>{y}</button>)}
        </div>
      )}
      {loading && <Skeleton h={120} radius="lg" aria-busy="true" />}
      {!loading && (nodes.status === 'missing' || file.status === 'missing') && (
        <p className={classes.none} data-testid="drives-missing">No congestion file for {year} yet.</p>
      )}
      {!loading && nodes.status === 'ready' && file.status === 'ready' && !rows.length && (
        <p className={classes.none} data-testid="drives-none">
          No constraint is associated with {code}&apos;s basis in {year}: none of the constraints that bound at least that year&apos;s minimum number of hours moved its price away from its hub enough to rank.
        </p>
      )}
      {rows.length > 0 && (
        <ol className={classes.drivesList} data-testid="drives-list">
          {rows.map((a) => {
            const c = byId.get(a.c) as Constraint;
            const pk = peakMonth(c);
            return (
              <li key={a.c} className={classes.drive} data-testid="drive">
                <div className={classes.driveMain}>
                  <a className={classes.driveName} href={constraintsHash(c.id, year, code)} data-testid="drive-name">{c.name}</a>
                  <span className={classes.driveLine}>{lineOrInterface(c)}</span>
                  <span className={classes.driveAssoc} data-testid="drive-contribution">
                    {WORDS.assoc} <b>{signedMwh(a.contribution)}/MWh</b> of average basis in {year}
                  </span>
                  {a.fewHours && (
                    <span className={classes.fewHours} data-testid="drive-few-hours">
                      Mostly from a few extreme hours: without {FEW_HOURS_CUT} it is {signedMwh(a.steady ?? 0)}/MWh, so it may not repeat.
                    </span>
                  )}
                </div>
                <div className={classes.driveSpark}>
                  <Sparkline hours={c.hours} year={year} mark={pk >= 0 ? pk : undefined} />
                  <span className={classes.fine}>{num(c.hoursYear)} binding hours in {year}</span>
                </div>
                <div className={classes.driveProjects}>
                  <span className={classes.lab}>Projects that may relieve it</span>
                  {projects.status === 'ready' ? <ProjectList projects={projects.data} constraint={c.id} isInterface={c.interface} asOf={projectsAsOf} shown={2} /> : <p className={classes.none}>{projects.status === 'loading' ? 'Loading…' : 'The planned projects file is not published yet.'}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <p className={classes.fine}>{WORDS.caveat} Basis is the node&apos;s price minus its hub&apos;s.</p>
    </>
  );
}
