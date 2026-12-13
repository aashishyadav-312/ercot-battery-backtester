// Data hooks for the constraints views. Every file is read once for the whole app (loadLive caches it). A file that is not published
// yet gives `missing`, and each page then says so instead of showing zeros.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLive } from '../../v7/data/live';
import { CONGESTION_INDEX_PATH, PROJECTS_PATH, constraintsPath, nodesPath } from './config';
import { parseConstraints, parseIndex, parseNodes, parseProjects, type CongestionIndex, type ConstraintsFile, type NodesFile, type Project } from './model';

export type Loaded<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'missing'; reason: string };

function useParsed<T>(path: string | null, parse: (raw: unknown) => T | null, what: string): Loaded<T> | { status: 'idle' } {
  const { data, error, loading } = useLive<unknown>(path);
  return useMemo(() => {
    if (path === null) return { status: 'idle' } as const;
    if (loading) return { status: 'loading' } as const;
    if (error) return { status: 'missing', reason: error } as const;
    const parsed = parse(data);
    return parsed ? ({ status: 'ready', data: parsed } as const) : ({ status: 'missing', reason: `The file is not ${what}.` } as const);
  }, [path, data, error, loading, parse, what]);
}

export const useCongestionIndex = () => useParsed<CongestionIndex>(CONGESTION_INDEX_PATH, parseIndex, 'a congestion index');
export const useConstraints = (year: number | null) => useParsed<ConstraintsFile>(year === null ? null : constraintsPath(year), parseConstraints, 'a constraints file');
export const useNodes = (year: number | null) => useParsed<NodesFile>(year === null ? null : nodesPath(year), parseNodes, 'a node associations file');
export const useProjects = (enabled = true) => useParsed<Project[]>(enabled ? PROJECTS_PATH : null, parseProjects, 'a projects file');

// ------------------------------------------------------------------ address

const readParam = (key: string): string | null => {
  const h = window.location.hash;
  return new URLSearchParams(h.includes('?') ? h.slice(h.indexOf('?') + 1) : '').get(key);
};

/**
 * One address parameter, kept in step with the hash. `set` rewrites the address without a new history entry (like the Fleet month), and
 * drops the parameter when the value is the default so shared links stay short.
 */
export function useQueryParam(key: string): [string | null, (value: string | null) => void] {
  const [value, setValue] = useState<string | null>(() => readParam(key));
  useEffect(() => {
    const on = () => setValue(readParam(key));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, [key]);
  const set = useCallback((next: string | null) => {
    setValue(next);
    const [path, query = ''] = window.location.hash.split('?');
    const q = new URLSearchParams(query);
    if (next === null) q.delete(key); else q.set(key, next);
    const qs = q.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${path || '#/market/constraints'}${qs ? `?${qs}` : ''}`);
  }, [key]);
  return [value, set];
}
