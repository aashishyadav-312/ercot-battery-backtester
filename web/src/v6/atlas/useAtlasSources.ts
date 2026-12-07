// The optional files the Atlas draws on. Every one is soft: when it is missing or fails, its part of the page is hidden or shows a dash,
// and the rest of the Atlas works.
import { useEffect, useMemo, useState } from 'react';
import { loadBatteries } from '../../v5/site/loadBatteries';
import { loadNodeIndex, loadPlaces } from '../../v4/geo/load';
import { listLocations } from '../prices';
import { loadNodeStats, type NodeStats } from './stats';
import { NO_CONTEXT, type Context } from './screener';
import type { BatteriesFile } from '../../v5/nearby';

/** One optional file, loaded once. */
function useSoft<T>(load: () => Promise<T | null>): T | null {
  const [v, setV] = useState<T | null>(null);
  useEffect(() => {
    let live = true;
    load().then((x) => live && setV(x)).catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return v;
}

export const useBatteries = (): BatteriesFile | null => useSoft(loadBatteries);

/** Years each location has a price file for, by code. Null until loaded; empty when the price index cannot be read. */
export function usePriceYears(): Map<string, number[]> | null {
  return useSoft(() => listLocations().then((l) => new Map(l.map((x) => [x.code, x.years])), () => new Map<string, number[]>()));
}

/** Node index (county, nearest city) and the places list, for the screener table. */
export function useGeoContext(batteries: BatteriesFile | null): Context {
  const index = useSoft(loadNodeIndex);
  const places = useSoft(loadPlaces);
  const units = batteries?.units ?? null;
  return useMemo(() => (index || places || units ? { index, places, batteries: units } : NO_CONTEXT), [index, places, units]);
}

/** The stats for one year; null while loading or when the file does not exist. */
export function useStats(year: number): NodeStats | null {
  const [state, setState] = useState<{ year: number; stats: NodeStats | null } | null>(null);
  useEffect(() => {
    let live = true;
    loadNodeStats(year).then((stats) => live && setState({ year, stats }));
    return () => { live = false; };
  }, [year]);
  return state?.year === year ? state.stats : null;
}
