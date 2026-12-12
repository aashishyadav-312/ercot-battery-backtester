// Data hooks for the Large load page: the address, the load zone's price years, and the solver runs for each reserve floor.
// Nothing here is shown directly; model.ts turns it into what the page prints.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadFourCp, loadStack } from '../../data/loader';
import { asOf as asPart } from '../../v4/stack';
import { loadPrices, type PriceFile } from '../../v6/prices';
import { NO_WHATIF, runDay, runYear, type DaySupport } from '../../v6/solve';
import { isAbort } from '../../v6/solve/pool';
import { useCatalog, type CatalogLocation } from '../../v6/scenario/catalog';
import { latestYear } from '../../v7/config/latestYear';
import { fourCpAvoided, type FourCpYear } from '../sizing';
import { readParams, paramsHash, type LargeLoadParams } from './address';
import { RESERVE_FLOORS, RUN_DEG_USD_PER_MWH, RUN_RTE } from './config';
import { windowsOf, yearView, type FloorResult, type Sized, type YearView } from './model';
import { sizeFor } from './model';

const STACK_DURATIONS = [1, 2, 4];

// ------------------------------------------------------------------ the address

/** The page's parameters, kept in step with the address. A change rewrites the address without adding a history entry. */
export function useLargeLoadParams(): [LargeLoadParams, (patch: Partial<LargeLoadParams>) => void] {
  const [p, setP] = useState<LargeLoadParams>(() => readParams(window.location.hash));
  useEffect(() => {
    const on = () => setP(readParams(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const ref = useRef(p);
  ref.current = p;
  const set = useCallback((patch: Partial<LargeLoadParams>) => {
    const next = { ...ref.current, ...patch };
    next.fmw = Math.min(next.fmw, next.lmw);
    ref.current = next;
    setP(next);
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${paramsHash(next)}`);
  }, []);
  return [p, set];
}

// ------------------------------------------------------------------ the load zone's years

export interface Place {
  /** The node, hub or zone the page was opened on. */
  loc: CatalogLocation | undefined;
  /** The price series that decides curtailment: the node's load zone (the node itself for a hub, a zone, or a node with no zone). */
  seriesCode: string;
  /** Years the series has, ascending. */
  seriesYears: number[];
  /** Years the node's own prices cover (the earnings run needs one of these). */
  nodeYears: number[];
  /** The year the animation and the earnings use. */
  year: number | null;
}

export function usePlace(p: LargeLoadParams): Place | null {
  const catalog = useCatalog();
  return useMemo(() => {
    if (!catalog) return null;
    const loc = catalog.find((l) => l.code === p.loc);
    const seriesCode = loc && loc.kind === 'node' && loc.zone && catalog.some((l) => l.code === loc.zone) ? loc.zone : p.loc;
    const series = catalog.find((l) => l.code === seriesCode) ?? loc;
    const nodeYears = loc?.years ?? [];
    const seriesYears = series?.years ?? [];
    const usable = nodeYears.filter((y) => seriesYears.includes(y));
    const year = p.year !== null && usable.includes(p.year) ? p.year : usable.length ? Math.max(...usable) : null;
    return { loc, seriesCode, seriesYears, nodeYears, year };
  }, [catalog, p.loc, p.year]);
}

export type YearsState =
  | { status: 'loading'; done: number; total: number }
  | { status: 'error'; message: string }
  | { status: 'ready'; sized: Sized | null; files: number };

/** Reads the series' price files (each once) and finds curtailment for every year under the current trigger and loads. */
export function useCurtailment(place: Place | null, p: LargeLoadParams): YearsState {
  const [files, setFiles] = useState<{ code: string; byYear: Map<number, PriceFile> }>({ code: '', byYear: new Map() });
  const [error, setError] = useState<string | null>(null);
  const code = place?.seriesCode ?? '';
  const yearsKey = place?.seriesYears.join(',') ?? '';

  useEffect(() => {
    if (!place || !place.seriesYears.length) return;
    let live = true;
    setError(null);
    setFiles((f) => (f.code === place.seriesCode ? f : { code: place.seriesCode, byYear: new Map() }));
    place.seriesYears.forEach((y) => {
      loadPrices(place.seriesCode, y).then(
        (file) => live && setFiles((f) => (f.code !== place.seriesCode ? f : { code: f.code, byYear: new Map(f.byYear).set(y, file) })),
        (e) => live && setError(e instanceof Error ? e.message : String(e)),
      );
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, yearsKey]);

  const total = place?.seriesYears.length ?? 0;
  const ready = place && files.code === code ? files.byYear : new Map<number, PriceFile>();
  const years = useMemo<YearView[]>(() => {
    if (!place || ready.size < total || !total) return [];
    return place.seriesYears.filter((y) => ready.has(y)).map((y) => yearView(y, ready.get(y)!.rt, p.trig, p.lmw, p.fmw));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, total, p.trig, p.lmw, p.fmw]);
  const sized = useMemo(() => sizeFor(years, p), [years, p]);

  if (place && !total) return { status: 'error', message: `No price files for ${p.loc}.` };
  if (error) return { status: 'error', message: error };
  if (!place || ready.size < total) return { status: 'loading', done: ready.size, total };
  return { status: 'ready', sized, files: ready.size };
}

// ------------------------------------------------------------------ earnings by reserve floor

export interface EarningsState {
  status: 'idle' | 'loading' | 'done' | 'error';
  /** Floors finished, 0 to 1. */
  progress: number;
  floors: Map<number, FloorResult>;
  error?: string;
  /** Plain-words notes about what could not be included (no 4CP file, no ancillary data). */
  notes: string[];
}
const NONE: EarningsState = { status: 'idle', progress: 0, floors: new Map(), notes: [] };

const nearestDuration = (h: number) => STACK_DURATIONS.reduce((best, d) => (Math.abs(d - h) < Math.abs(best - h) ? d : best), STACK_DURATIONS[0]);

/**
 * Solves the node for the chosen year at each reserve floor through the shared pool. Each run serves the load during the year's
 * curtailed windows, keeps the floor otherwise, and adds the 4CP charges the schedule happened to avoid.
 */
export function useEarnings(place: Place | null, view: YearView | undefined, sized: Sized | null, p: LargeLoadParams, debounceMs = 400): EarningsState {
  const [state, setState] = useState<EarningsState>(NONE);
  const enabled = !!(place?.loc && place.year !== null && view && sized && sized.size.mw > 0 && sized.size.mwh > 0);
  const key = enabled
    ? JSON.stringify([p.loc, place!.year, sized!.size.mw, sized!.size.mwh, sized!.size.curtailedMw, p.trig, p.lmw, p.fmw, p.as])
    : '';

  useEffect(() => {
    if (!enabled || !place || !view || !sized) { setState(NONE); return; }
    const year = place.year!;
    const size = sized.size;
    const ctl = new AbortController();
    const windows = windowsOf(view.curtail);
    const run = {
      location: p.loc, startDate: `${year}-01-01`, endDate: `${year}-12-31`,
      powerMw: size.mw, durationH: size.mwh / size.mw, rte: RUN_RTE, degCost: RUN_DEG_USD_PER_MWH,
    };
    const timer = setTimeout(async () => {
      setState({ status: 'loading', progress: 0, floors: new Map(), notes: [] });
      const notes: string[] = [];
      try {
        const fourCp: FourCpYear | null = await loadFourCp(year).catch(() => null);
        if (!fourCp) notes.push(`There is no 4CP file for ${year}, so 4CP charges avoided are left out.`);
        const stack = p.as ? await loadStack(year, nearestDuration(run.durationH), 'realistic').then((f) => f.nodes[p.loc] ?? null).catch(() => null) : null;
        if (p.as && !stack) notes.push('Ancillary services are on, but there are no ancillary results for this node and year, so only energy is counted.');
        let done = 0;
        await Promise.all(RESERVE_FLOORS.map(async (rf) => {
          const support: DaySupport = {
            reserve: { floorFrac: rf / 100 },
            mustServe: { mw: size.curtailedMw, windows },
          };
          const res = await runYear(run, { ...support, lane: `largeload:${rf}`, signal: ctl.signal });
          let fourCpUsd = 0;
          if (fourCp) {
            for (const [i, iv] of fourCp.intervals.entries()) {
              try {
                const day = await runDay(run, iv.interval_ending_local.slice(0, 10), NO_WHATIF, { ...support, lane: `largeload:4cp:${rf}:${i}`, signal: ctl.signal });
                const grid = { startMs: day.intervals[0].t, stepMs: day.intervals[1].t - day.intervals[0].t };
                const net = day.intervals.map((x) => x.dischargeMw - x.chargeMw);
                fourCpUsd += fourCpAvoided({ ...fourCp, intervals: [iv] }, grid, net, p.lmw).totalUsd;
              } catch (e) {
                if (isAbort(e)) throw e;
              }
            }
          }
          const kw = size.mw * 1000;
          const ancillaryUsd = stack ? Math.max(0, asPart(stack)) * kw * (1 - rf / 100) : 0;
          const f: FloorResult = {
            rf,
            energyUsd: res.run.metrics.revenue_per_kw_year * kw,
            ancillaryUsd,
            fourCpUsd,
            servedMwh: res.days.reduce((a, d) => a + (d.servedMwh ?? 0), 0),
            shortMwh: res.days.reduce((a, d) => a + (d.shortMwh ?? 0), 0),
          };
          done++;
          if (!ctl.signal.aborted) setState((s) => ({ ...s, status: 'loading', progress: done / RESERVE_FLOORS.length, floors: new Map(s.floors).set(rf, f), notes }));
        }));
        if (!ctl.signal.aborted) setState((s) => ({ ...s, status: 'done', progress: 1, notes }));
      } catch (e) {
        if (ctl.signal.aborted || isAbort(e)) return;
        setState({ status: 'error', progress: 0, floors: new Map(), notes, error: e instanceof Error ? e.message : String(e) });
      }
    }, debounceMs);
    return () => { clearTimeout(timer); ctl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return state;
}

export { latestYear };
