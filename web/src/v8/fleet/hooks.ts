// Data and state hooks for the Fleet page. Every file is read once for the whole app (loadLive caches it).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadLive, useLive } from '../../v7/data/live';
import { FLEET_INDEX_PATH, PLAY_MS_PER_MONTH, monthPath } from './config';
import { nextMonth } from './model';
import { isMonth, parseIndex, parseMonth, type FleetIndex, type FleetMonth } from './types';

/** fleet/index.json. `missing` covers a 404, a site with no shared data and a file that is not an index. */
export function useFleetIndex(): { status: 'loading' } | { status: 'ready'; index: FleetIndex } | { status: 'missing'; reason: string } {
  const { data, error, loading } = useLive<unknown>(FLEET_INDEX_PATH);
  return useMemo(() => {
    if (loading) return { status: 'loading' } as const;
    if (error) return { status: 'missing', reason: error } as const;
    const index = parseIndex(data);
    return index ? ({ status: 'ready', index } as const) : ({ status: 'missing', reason: 'The file is not a fleet index.' } as const);
  }, [data, error, loading]);
}

/** Every month's file, filling in as each arrives. A month that fails to load is left out (and listed in `failed`). */
export function useFleetMonths(months: readonly string[]): { files: ReadonlyMap<string, FleetMonth>; failed: ReadonlySet<string>; pending: boolean } {
  const key = months.join(',');
  const [state, setState] = useState<{ key: string; files: Map<string, FleetMonth>; failed: Set<string>; done: number }>({ key: '', files: new Map(), failed: new Set(), done: 0 });
  useEffect(() => {
    let live = true;
    const list = key ? key.split(',') : [];
    // The newest month first, so the table can show while the older ones still load.
    for (const m of [...list].reverse()) {
      loadLive<unknown>(monthPath(m)).then(
        (raw) => {
          const f = parseMonth(raw);
          if (!live) return;
          setState((s) => {
            const base = s.key === key ? s : { key, files: new Map<string, FleetMonth>(), failed: new Set<string>(), done: 0 };
            const files = new Map(base.files);
            const failed = new Set(base.failed);
            if (f && f.month === m) files.set(m, f); else failed.add(m);
            return { key, files, failed, done: base.done + 1 };
          });
        },
        () => {
          if (!live) return;
          setState((s) => {
            const base = s.key === key ? s : { key, files: new Map<string, FleetMonth>(), failed: new Set<string>(), done: 0 };
            return { key, files: base.files, failed: new Set(base.failed).add(m), done: base.done + 1 };
          });
        },
      );
    }
    return () => { live = false; };
  }, [key]);
  const current = state.key === key;
  return {
    files: current ? state.files : new Map(),
    failed: current ? state.failed : new Set(),
    pending: !current || state.done < months.length,
  };
}

const readMonth = (): string | null => {
  const h = window.location.hash;
  const m = new URLSearchParams(h.includes('?') ? h.slice(h.indexOf('?') + 1) : '').get('m');
  return isMonth(m) ? m : null;
};

/** The month on screen: `m` in the address when it names a month on file, else the latest. Changing it rewrites the address without a new history entry. */
export function useMonth(months: readonly string[], latest: string): [string, (m: string) => void] {
  const [asked, setAsked] = useState<string | null>(readMonth);
  useEffect(() => {
    const on = () => setAsked(readMonth());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const month = asked && months.includes(asked) ? asked : latest;
  const set = useCallback((m: string) => {
    setAsked(m);
    const h = window.location.hash;
    const [path, query = ''] = h.split('?');
    const q = new URLSearchParams(query);
    if (m === latest) q.delete('m'); else q.set('m', m);
    const qs = q.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${path || '#/fleet'}${qs ? `?${qs}` : ''}`);
  }, [latest]);
  return [month, set];
}

/**
 * Steps the month forward every `stepMs` and stops at the last one. `play` from the last month starts again at the first.
 * The page owns the month; the player only asks for the next one.
 */
export function usePlayer(months: readonly string[], month: string, setMonth: (m: string) => void, stepMs = PLAY_MS_PER_MONTH) {
  const [playing, setPlaying] = useState(false);
  const at = useRef(month);
  at.current = month;
  useEffect(() => {
    if (!playing) return;
    const id = window.setTimeout(() => {
      const n = nextMonth(months, at.current);
      if (n) setMonth(n);
      else setPlaying(false);
    }, stepMs);
    return () => window.clearTimeout(id);
  }, [playing, month, months, setMonth, stepMs]);
  const play = useCallback(() => {
    if (nextMonth(months, at.current) === null && months.length) setMonth(months[0]);
    setPlaying(true);
  }, [months, setMonth]);
  const pause = useCallback(() => setPlaying(false), []);
  return { playing, play, pause };
}
