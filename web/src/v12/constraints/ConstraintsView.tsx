// Market > Constraints, the congestion half (v12 Step 4). Developers: will this node's premium last? Analysts: what bound, when, and how hard.
// Month by month, a constraint's binding hours, the nodes whose price moved with it, and the planned projects that may relieve it.
// Data: congestion/ on the shared data (Step 3). Nothing is typed here; every figure comes from those files.
import { useEffect, useMemo } from 'react';
import { Alert, Button, SimpleGrid, Skeleton, Slider } from '@mantine/core';
import { useReducedMotion } from '@mantine/hooks';
import { Card } from '../../components/Card';
import { Kpi } from '../../components/Kpi';
import { MONTHS, fmtDate, num, pct, usd } from '../../data/format';
import chip from '../../v7/ui/DataThrough.module.css';
import { useGeo } from '../../v7/report/hooks';
import { reportHash } from '../../v7/report/params';
import { ChartCard } from '../../v6/ui/ChartCard';
import { useMonth, usePlayer } from '../../v8/fleet/hooks';
import { constraintCsv, constraintOption } from './charts';
import { CongestionMap } from './CongestionMap';
import { FEW_HOURS, FEW_HOURS_CUT, MAP_LIST_ROWS, MIN_BINDING_HOURS, PLAY_MS_PER_MONTH, SOURCES, WORDS } from './config';
import { ConstraintsTable } from './ConstraintsTable';
import { useConstraints, useCongestionIndex, useNodes, useProjects, useQueryParam } from './hooks';
import { isPartialMonth, lineOrInterface, lineText, monthIndex, monthName, monthsOf, nodesFor, peakMonth, rankByMonth, signedMwh, strength, yearStats, type Constraint, type ConstraintsFile } from './model';
import { ProjectList } from './ProjectList';
import classes from './Constraints.module.css';

const waiting = (h: number) => <Skeleton h={h} radius="lg" aria-busy="true" />;

export function ConstraintsView({ year }: { year: number }) {
  const index = useCongestionIndex();
  if (index.status === 'loading' || index.status === 'idle') return <div data-testid="congestion-loading">{waiting(240)}</div>;
  if (index.status === 'missing') {
    return (
      <Alert color="yellow" title="Constraint data is not published yet" role="status" data-testid="congestion-missing">
        The monthly files of binding transmission constraints are not on the site yet, so there is nothing to rank. The basis section below does not depend on them.
      </Alert>
    );
  }
  const { years, through, projectsAsOf } = index.data;
  const shown = years.includes(year) ? year : years[years.length - 1];
  return <Loaded year={shown} asked={year} through={through} projectsAsOf={projectsAsOf} />;
}

function Loaded({ year, asked, through, projectsAsOf }: { year: number; asked: number; through: string | null; projectsAsOf: string | null }) {
  const file = useConstraints(year);
  if (file.status === 'loading' || file.status === 'idle') return <div data-testid="congestion-loading">{waiting(240)}</div>;
  if (file.status === 'missing') {
    return <Alert color="yellow" title={`No constraint file for ${year}`} role="status" data-testid="congestion-missing">{file.reason}</Alert>;
  }
  return <Body file={file.data} year={year} asked={asked} through={through} projectsAsOf={projectsAsOf} />;
}

function Body({ file, year, asked, through, projectsAsOf }: { file: ConstraintsFile; year: number; asked: number; through: string | null; projectsAsOf: string | null }) {
  const reduce = useReducedMotion();
  const geo = useGeo(true);
  const nodes = useNodes(year);
  const projects = useProjects();
  const months = useMemo(() => monthsOf(year, through), [year, through]);
  const [month, setMonth] = useMonth(months, months[months.length - 1] ?? `${year}-01`);
  const { playing, play, pause } = usePlayer(months, month, setMonth, PLAY_MS_PER_MONTH);
  const [asked_c, setC] = useQueryParam('c');
  const mi = monthIndex(month);
  const last = Math.max(0, months.length - 1);
  const stats = useMemo(() => yearStats(file), [file]);
  const rows = useMemo(() => rankByMonth(file, mi), [file, mi]);
  const selected: Constraint | null = file.constraints.find((c) => c.id === asked_c) ?? stats.top;
  useEffect(() => { pause(); }, [year, pause]);

  if (!file.constraints.length || !selected) {
    return <Alert color="gray" title={`No constraint reached ${MIN_BINDING_HOURS} binding hours in ${year}`} role="status" data-testid="congestion-empty">There is nothing to rank for this year.</Alert>;
  }
  const nodeFile = nodes.status === 'ready' ? nodes.data : null;
  const mine = nodeFile ? nodesFor(nodeFile, selected.id) : [];
  const pk = peakMonth(selected);
  const slider = (
    <div className={classes.play}>
      {!reduce && (
        <Button className={classes.playBtn} variant={playing ? 'default' : 'filled'} onClick={playing ? pause : play} aria-pressed={playing} data-testid="congestion-play">
          {playing ? 'Pause' : 'Play'}
        </Button>
      )}
      <div className={classes.slider}>
        <Slider
          min={0} max={Math.max(1, months.length - 1)} step={1} value={Math.max(0, months.indexOf(month))} label={(i) => monthName(months[i] ?? month)}
          onChange={(i) => { pause(); setMonth(months[i]); }} aria-label="Month" thumbLabel="Month" marks={months.map((_, i) => ({ value: i }))}
        />
      </div>
      <span className={classes.monthBig} aria-live="polite" data-testid="congestion-month">{monthName(month)}</span>
    </div>
  );

  return (
    <div className={classes.stack} data-testid="constraints-view">
      <div className={classes.through}>
        {through && (
          // The page header's chip is the price date (the basis charts below); this one is the constraint files' own date.
          <span className={chip.chip} data-testid="constraints-through">
            <span className={chip.dot} aria-hidden="true" />
            Constraints through {fmtDate(through)}
          </span>
        )}
        {asked !== year && <span className={classes.fine} role="note" data-testid="year-note">No constraint data for {asked}; showing {year}.</span>}
      </div>

      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
        <Kpi label="Most binding" value={stats.top?.name} hint={stats.top ? `${num(stats.top.hoursYear)} hours in ${year}. ${lineOrInterface(stats.top)}` : ''} />
        <Kpi
          label="Worth most to relieve" value={stats.mostValue ? usd(stats.mostValue.value, 0) : '–'} unit="per MW"
          hint={stats.mostValue ? `${stats.mostValue.c.name}: what one more megawatt of room was worth over the hours it bound in ${year} (shadow price x hours).` : 'No shadow price on file'}
        />
        <Kpi label="Constraints in play" value={num(stats.count)} hint={`Each bound at least ${MIN_BINDING_HOURS} hours in ${year}.`} />
      </SimpleGrid>

      <Card
        title="Month by month"
        subtitle="Press play, or drag the month. The table ranks what bound that month; the map shows the nodes whose basis is associated with the constraint you pick."
        csv={() => ({
          filename: `chargeline-constraints-${month}.csv`,
          headers: ['constraint', 'binding_hours', 'mean_shadow_usd_per_mwh', 'max_shadow_usd_per_mwh'],
          rows: rows.map((c) => [c.id, c.hours[mi], c.meanShadow[mi], c.maxShadow[mi]]),
        })}
      >
        {() => (
          <div className={classes.player}>
            {slider}
            {isPartialMonth(month, through) && through && <p className={classes.fine} role="note" data-testid="partial-month">{monthName(month)} is a part month: the data runs through {fmtDate(through)}.</p>}
            <div className={classes.split}>
              <div className={classes.mapCol}>
                <CongestionMap
                  outline={geo.outline} nodeIndex={geo.nodeIndex} nodes={nodeFile} constraint={selected.id} strength={strength(selected, mi)}
                  label={`Texas map: ${mine.length} nodes associated with ${selected.name} in ${year}, shown for ${monthName(month)}. The list beside it names the strongest.`}
                />
                <ul className={classes.legend} aria-label="Map key">
                  <li><span className={classes.swatch} data-up="true" />Above its hub when it bound</li>
                  <li><span className={classes.swatch} />Below its hub</li>
                </ul>
                {nodes.status === 'missing' && <p className={classes.none} data-testid="nodes-missing">Node associations are not published yet, so the map has no nodes to light.</p>}
                {nodes.status === 'ready' && !mine.length && <p className={classes.none} data-testid="nodes-none">No node has {selected.name} among its top three constraints in {year}.</p>}
                {mine.length > 0 && (
                  <div data-testid="map-list">
                    <p className={classes.listHead}>Nodes most associated with {selected.name}, {year}</p>
                    <ol className={classes.nodeList}>
                      {mine.slice(0, MAP_LIST_ROWS).map((n) => (
                        <li key={n.code}><a href={reportHash({ loc: n.code })}>{n.code}</a><span className={classes.num}>{signedMwh(n.contribution)}/MWh</span></li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
              <div className={classes.tableCol}>
                <ConstraintsTable rows={rows} chosen={selected} month={month} year={year} selected={selected.id} onSelect={(id) => setC(id === stats.top?.id ? null : id)} last={last} />
              </div>
            </div>
            <p className={classes.fine}>{WORDS.caveat}</p>
          </div>
        )}
      </Card>

      <div className={classes.twoCol}>
        <ChartCard
          title={`${selected.name}: binding hours by month`}
          subtitle={`Hours ${selected.name} bound in each month of ${year}, with the mean shadow price of those hours. ${lineText(selected) ? `Line: ${lineText(selected)}.` : ''}`}
          note={`A shadow price is what one more megawatt of room would have been worth that interval. ${selected.contingency ? `Most often with contingency ${selected.contingency}. ` : ''}${pk >= 0 ? `Busiest in ${MONTHS[pk]}.` : ''}`}
          height={300}
          option={(t) => constraintOption(t, selected, mi, last)}
          csv={() => constraintCsv(selected, year)}
          label={`Binding hours by month for ${selected.name} in ${year}`}
        />
        <Card title="Projects that may relieve it" subtitle={`Planned transmission projects in ERCOT's tracking report that match ${selected.name} by name or county.`}>
          {() => (
            <div data-testid="relief">
              {projects.status === 'loading' && waiting(80)}
              {projects.status === 'missing' && <p className={classes.none} data-testid="projects-missing">The planned projects file is not published yet.</p>}
              {projects.status === 'ready' && <ProjectList projects={projects.data} constraint={selected.id} isInterface={selected.interface} asOf={projectsAsOf} />}
              {projectsAsOf && <p className={classes.fine}>ERCOT tracking report as of {projectsAsOf}.</p>}
            </div>
          )}
        </Card>
      </div>

      <MethodNote />
    </div>
  );
}

export function MethodNote() {
  return (
    <details className={classes.method} data-testid="constraints-method">
      <summary>How these numbers are made</summary>
      <ul>
        <li><b>Binding.</b> A constraint binds when ERCOT&apos;s real-time dispatch gives it a shadow price above zero. Hours are counted from 5-minute dispatch runs.</li>
        <li><b>Associated with.</b> For a node, the lift is its average basis (node price minus hub price) while the constraint binds, minus its average basis otherwise. Multiplied by the share of intervals the constraint binds, that is its contribution in $/MWh of average basis. Constraints under {MIN_BINDING_HOURS} binding hours in a year are left out.</li>
        <li><b>Few hours.</b> Each association is worked out again without {FEW_HOURS_CUT} (about {FEW_HOURS.hoursAYear} hours a year). When that keeps less than {pct(FEW_HOURS.keep)} of it, the report says most of it comes from a few extreme hours: a premium that may not repeat.</li>
        <li><b>Worth most to relieve.</b> The shadow price added up over every hour the constraint bound: what one more megawatt of room on it was worth that year, in dollars per MW. A constraint that hits the price cap for a few minutes does not top it.</li>
        <li><b>Gaps.</b> ERCOT&apos;s archive lacks some hourly files (most in 2022 and 2023). Hours with no file count as not binding, so binding hours there can run low.</li>
        <li><b>Not proof.</b> {WORDS.caveat}</li>
        <li><b>Projects.</b> A project is matched by a substation or line it names. Only for a line that no project names, projects in the same county at the same or higher voltage are listed as leads. In-service dates are the owner&apos;s, as ERCOT reports them, and they move.</li>
      </ul>
      <ul className={classes.sources}>
        {SOURCES.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.name}</a></li>)}
      </ul>
    </details>
  );
}
