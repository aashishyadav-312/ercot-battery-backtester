// Studio, any node, live (v6 Step 4). The ten built-in locations still load their precomputed result at once when the inputs match
// a preset; everything else runs on the solver pool through `useRun`. While a run is in progress a thin line shows the progress
// and the last result stays on screen, dimmed; the first run fills the charts in as months finish.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { fmtDate, num, usd } from '../../data/format';
import { loadNodes, loadRun as loadRunFile } from '../../data/loader';
import { locFull } from '../../data/site';
import { applyPatch, initialForm, presetFor, resultKey, scaleRun } from '../../data/studio';
import type { IndexRun, NodesFile, Run } from '../../data/types';
import { FORM_DEFAULTS, toParams, type Coverage, type CustomForm } from '../../custom/params';
import { useRun, type CustomRunResult, type WhatIf } from '../solve';
import { NO_WHATIF, isBaseWhatIf, parseWhatIf } from '../solve/whatif';
import { hashQuery, parseCompare, scenarioQuery, type CompareEntry } from '../scenario/scenario';
import { OWN_CODE, hasOwnPrices, isOwnCode, ownYear, setOwnPrices, solverLocation } from '../prices/own';
import { CompareSection } from '../compare/CompareSection';
import { addEntry, removeEntry, swapMain } from '../compare/model';
import { WhatIfCard } from '../whatif/WhatIfCard';
import { OwnPricesCard } from '../whatif/OwnPricesCard';
import { Toolbar } from '../whatif/Toolbar';
import mine from '../whatif/WhatIf.module.css';
import { useSectionJump } from '../home/sectionJump';
import { Inputs } from './Inputs';
import { Results } from './Sections';
import { SECTIONS, exampleChips, studioQuery, withExtras } from './model';
import type { NodeSelection } from '../../data/types';
import classes from '../../pages/Studio.module.css';

/** The solver runs at this power; the result is scaled to the power in the form (revenue per kW does not depend on it). */
const SOLVE_POWER_MW = FORM_DEFAULTS.powerMw;

/** What is on screen: a result, the inputs it was made with, and where it came from. */
interface Shown {
  source: 'preset' | 'solved';
  form: CustomForm;
  key: string;
  run: Run;
  file?: string;
  ms?: number;
  skippedDays?: string[];
  daSkippedDays?: string[];
}

const currentQuery = () => hashQuery(window.location.hash);
/** The whole scenario goes in the address: the inputs, the what-if and the comparison. */
const writeAddress = (f: CustomForm, w: WhatIf, c: CompareEntry[]) => history.replaceState(null, '', `#/battery?${studioQuery(f, withExtras(currentQuery(), w, c))}`);
/** The solver's inputs for a form. My prices carry the revision of the upload, so a new upload never reuses old results. */
const solveParams = (f: CustomForm) => { const p = toParams({ ...f, powerMw: SOLVE_POWER_MW }); return { ...p, location: solverLocation(p.location) }; };
/** My prices are named plainly everywhere the run says where it is. */
const named = (run: Run): Run => (isOwnCode(run.meta.location) ? { ...run, meta: { ...run.meta, location: OWN_CODE } } : run);

interface Props {
  index: IndexRun[];
  nodes: NodeSelection | null;
  coverage: Coverage[];
  /** Shown above the page title (the V4 mode switch). */
  top?: ReactNode;
  loadRun?: (file: string) => Promise<Run>;
  /** The latest all-node file, for the "top node" example. */
  loadAllNodes?: () => Promise<NodesFile>;
}

export function StudioView({ index, coverage: builtCoverage, top, loadRun = loadRunFile, loadAllNodes = loadNodes }: Props) {
  // My prices, once uploaded, are one more location with one year of prices. `ownRev` re-reads them when they change.
  const [ownRev, setOwnRev] = useState(0);
  const coverage = useMemo<Coverage[]>(() => {
    const y = hasOwnPrices() ? ownYear() : null;
    return y ? [...builtCoverage, { location: OWN_CODE, year: y, first: `${y}-01-01`, last: `${y}-12-31` }] : builtCoverage;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [builtCoverage, ownRev]);
  const [form, setForm] = useState<CustomForm>(() => initialForm(currentQuery(), coverage, index));
  const [whatIf, setWhatIf] = useState<WhatIf>(() => parseWhatIf(currentQuery()));
  const [cmp, setCmp] = useState<CompareEntry[]>(() => parseCompare(new URLSearchParams(currentQuery()).get('cmp')));
  const [query, setQuery] = useState(currentQuery);
  const [presetRun, setPresetRun] = useState<{ key: string; run: Run; file: string } | null>(null);
  const [presetError, setPresetError] = useState<string | null>(null);
  const [allNodes, setAllNodes] = useState<NodesFile | null>(null);
  const last = useRef<Shown | null>(null);

  const key = resultKey(form);
  const preset = isBaseWhatIf(whatIf) ? presetFor(form, index) : null;

  const set = useCallback((patch: Partial<CustomForm>) => {
    setForm((cur) => {
      return applyPatch(cur, patch, index, coverage);
    });
  }, [index, coverage]);

  // The address names the page: write it on arrival and after every change (replaceState: typing stays out of the history and
  // fires no hashchange), and read it again when a link or Back changes it.
  useEffect(() => { writeAddress(form, whatIf, cmp); setQuery(currentQuery()); }, [form, whatIf, cmp]);
  useEffect(() => {
    const on = () => {
      if (!/^#\/(battery|studio|custom|compare)(\/|\?|$)/.test(window.location.hash) || /^#\/(battery|studio)\/(day|economics)/.test(window.location.hash)) return;
      setForm(initialForm(currentQuery(), coverage, index));
      setWhatIf(parseWhatIf(currentQuery()));
      setCmp(parseCompare(new URLSearchParams(currentQuery()).get('cmp')));
      setQuery(currentQuery());
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, [coverage, index]);

  useEffect(() => {
    let live = true;
    loadAllNodes().then((f) => live && setAllNodes(f)).catch(() => undefined);
    return () => { live = false; };
  }, [loadAllNodes]);

  // A preset shows as soon as its file arrives (a few hundred kB at most, cached after the first time).
  useEffect(() => {
    if (!preset) return;
    let live = true;
    setPresetError(null);
    loadRun(preset.file).then((run) => live && setPresetRun({ key, run, file: preset.file })).catch((e) => live && setPresetError(String(e)));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset?.file, key]);

  // Everything else runs on the pool: debounced, cancelling the run before it, charts filling in as months finish.
  const params = useMemo(() => (preset ? null : solveParams(form)), [preset, form, ownRev]); // eslint-disable-line react-hooks/exhaustive-deps
  const state = useRun(params, whatIf);
  // While a what-if is on the base run goes beside it (the pool keeps both, so moving the slider back is instant).
  const whatIfOn = !isBaseWhatIf(whatIf);
  const baseParams = useMemo(() => (whatIfOn ? solveParams(form) : null), [whatIfOn, form, ownRev]); // eslint-disable-line react-hooks/exhaustive-deps
  const baseState = useRun(baseParams, NO_WHATIF);

  // The result on screen. `current` is false while a new one is on its way and the last one is kept, dimmed.
  let shown: Shown | null = null;
  let current = false;
  if (preset) {
    if (presetRun && presetRun.key === key) {
      shown = { source: 'preset', form, key, run: presetRun.run, file: presetRun.file };
      current = true;
    }
  } else if (state.result && (state.status === 'done' || state.status === 'partial')) {
    const r: CustomRunResult = state.result;
    shown = { source: 'solved', form, key, run: named(r.run), ms: state.ms, skippedDays: r.skippedDays, daSkippedDays: r.daSkippedDays };
    current = true;
  }
  if (shown && current) last.current = shown;
  const display = shown ?? last.current;
  const running = !preset ? state.status === 'loading' || state.status === 'partial' : !presetRun || presetRun.key !== key;
  const progress = !preset && state.status !== 'idle' ? state.progress : 0;
  const error = !preset && state.status === 'error' ? state.error ?? 'The run failed' : presetError;
  const view = useMemo(() => (display ? scaleRun(display.run, form.powerMw) : null), [display, form.powerMw]);
  const dimmed = !!display && !current;
  useSectionJump(!!display && current); // `at=plan` in the address (a Home link) scrolls to that section once
  // The base run, only when both runs have finished, so a chip never compares two different inputs.
  const baseRun = whatIfOn && state.status === 'done' && baseState.status === 'done' && baseState.result ? named(baseState.result.run) : undefined;

  const examples = useMemo(() => exampleChips(index, coverage, allNodes, form), [index, coverage, allNodes, form]);

  return (
    <div className={classes.page}>
      <section className={classes.hero} aria-labelledby="studio-title">
        {top}
        <p className={classes.eyebrow}>Battery · your battery on real ERCOT prices</p>
        <h1 id="studio-title" className={classes.h1}>Run your own battery.</h1>
        <p className={classes.lede}>
          Choose any location, a year and a battery. This page replays the prices day by day and shows what it would have earned, and how much
          of that a day-ahead plan keeps. Precomputed runs show at once; every other input is solved in your browser with the same model,
          as you change it. Nothing is sent to a server, and the address bar keeps your inputs.
        </p>
      </section>

      <div className={classes.layout}>
        <Inputs form={form} coverage={coverage} index={index} set={set} preset={preset} examples={examples}>
          <WhatIfCard whatIf={whatIf} onChange={setWhatIf} />
          <OwnPricesCard
            year={Number(form.startDate.slice(0, 4))} active={form.location === OWN_CODE}
            onLoaded={(file) => {
              setOwnPrices(file);
              setOwnRev((r) => r + 1);
              const y = file.header.year;
              setForm((cur) => ({ ...cur, location: OWN_CODE, startDate: `${y}-01-01`, endDate: `${y}-12-31` }));
            }}
            onUse={() => { const y = ownYear(); if (y) setForm((cur) => ({ ...cur, location: OWN_CODE, startDate: `${y}-01-01`, endDate: `${y}-12-31` })); }}
            onClear={() => { setOwnPrices(null); setOwnRev((r) => r + 1); if (form.location === OWN_CODE) set({ location: FORM_DEFAULTS.location }); }}
          />
        </Inputs>

        <div className={classes.results}>
          <RunStatus
            form={form} display={display} current={current} running={running} progress={progress} error={error}
          />
          {whatIfOn && (
            <div className={mine.banner} role="note" data-testid="whatif-banner">
              <p><strong>What-if on past prices, not a forecast.</strong> Each figure below is set against the same battery on the real prices.</p>
              <button type="button" className={classes.quiet} onClick={() => setWhatIf(NO_WHATIF)} data-testid="banner-reset">Reset</button>
            </div>
          )}
          <Toolbar
            form={form} cmp={cmp} query={scenarioQuery(query)}
            onAdd={() => setCmp((c) => addEntry(c, form))}
            onLoad={(q) => { window.location.hash = `#/battery?${q}`; }}
          />
          <nav className={classes.anchors} aria-label="Sections of this run" data-testid="anchors">
            {(cmp.length ? [...SECTIONS, { id: 'compare', label: 'Compare' }] : SECTIONS).map((s) => (
              <button key={s.id} type="button" className={classes.anchor} onClick={() => scrollToSection(s.id)} data-testid={`anchor-${s.id}`}>{s.label}</button>
            ))}
          </nav>
          {view && display ? (
            <div className={classes.sections} data-stale={dimmed || undefined} aria-busy={running || undefined} data-testid="results">
              <Results
                run={view} base={baseRun} whatIf={whatIfOn} form={display.form} index={index} query={query}
                onDuration={(durationH) => set({ durationH })} onStrategy={(strategy) => set({ strategy })}
              />
            </div>
          ) : (
            <p className={classes.small} role="status" data-testid="waiting">{error ? '' : 'Loading the first result…'}</p>
          )}
          {cmp.length > 0 && (
            <CompareSection
              form={form} cmp={cmp} whatIf={whatIf} coverage={coverage} mainRun={current && display ? display.run : null}
              onRemove={(i) => setCmp((c) => removeEntry(c, i))}
              onMakeMain={(i) => {
                const { list, main } = swapMain(cmp, i, form);
                setCmp(list);
                const range = coverage.find((c) => c.location === main.location && c.year === main.year);
                set({ location: main.location, durationH: main.durationH, ...(range ? { startDate: range.first, endDate: range.last } : {}) });
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function scrollToSection(id: string) {
  const el = document.getElementById(`studio-${id}`);
  el?.scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}

function inputsLine(f: CustomForm, powerMw: number) {
  const energy = powerMw * f.durationH;
  return `${num(powerMw, powerMw % 1 ? 1 : 0)} MW / ${num(energy, energy % 1 ? 1 : 0)} MWh · ${locFull(f.location)} · `
    + `${fmtDate(f.startDate)} to ${fmtDate(f.endDate)} · ${num(f.rtePct, f.rtePct % 1 ? 1 : 0)}% round trip · `
    + `${usd(f.degCost, f.degCost % 1 ? 2 : 0)}/MWh degradation · starts ${num(f.socPct, f.socPct % 1 ? 1 : 0)}% charged`;
}

function RunStatus({ form, display, current, running, progress, error }: {
  form: CustomForm; display: Shown | null; current: boolean; running: boolean; progress: number; error: string | null;
}) {
  const r = display?.run;
  return (
    <section className={classes.card} aria-labelledby="summary-title" data-testid="run-summary">
      <h2 id="summary-title" className={classes.eyebrowMuted}>Run summary</h2>
      <p className={classes.inputsLine} data-testid="summary-inputs">{inputsLine(display?.form ?? form, form.powerMw)}</p>
      {display && r && (
        <p className={classes.status} data-source={display.source} data-testid="summary-source">
          <span className={classes.dot} aria-hidden="true" />
          {display.source === 'preset'
            ? <>Precomputed · {num(r.meta.days_solved)} days · results/{display.file}</>
            : <>Solved in your browser · {num(r.meta.days_solved)} days{display.ms ? ` in ${num(display.ms / 1000, 1)} s` : ''}{r.metrics.milp_days ? ` · ${num(r.metrics.milp_days)} re-solved as MILP` : ''}</>}
        </p>
      )}
      {display?.source === 'solved' && (display.skippedDays?.length || display.daSkippedDays?.length) ? (
        <p className={classes.small}>
          {display.skippedDays?.length ? `Skipped for missing prices: ${display.skippedDays.map(fmtDate).join(', ')}. ` : ''}
          {display.daSkippedDays?.length ? `The day-ahead plan skipped ${num(display.daSkippedDays.length)} day(s) whose day-ahead prices were incomplete.` : ''}
        </p>
      ) : null}
      {display && !current && running && (
        <p className={classes.staleNote} role="status" data-testid="stale">Showing the last result, dimmed, while the new inputs run.</p>
      )}
      {running && (
        <div className={classes.thin} aria-live="polite" data-testid="progress">
          <div
            className={classes.track} role="progressbar" aria-label="Run progress" aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)} data-indeterminate={progress === 0 || undefined}
          >
            <div className={classes.progressFill} style={{ transform: `scaleX(${progress})` }} />
          </div>
          <p className={classes.small}>{progress > 0 ? `Solving: ${Math.round(progress * 100)}%` : 'Loading prices and the solver…'}</p>
        </div>
      )}
      {error && <p className={classes.error} role="alert">The run failed: {error}</p>}
    </section>
  );
}
