// Data for the small charts on Home. Each loads once its card is near the screen, so the first paint of Home does not wait for it
// and does not pull the price file before it is needed.
import { useEffect, useState, type RefObject } from 'react';
import { loadRun, loadWalkthrough } from '../../data/loader';
import type { Run, Walkthrough } from '../../data/types';
import { loadPrices } from '../prices';
import { gridsOf, hourByMonth, type HourMonth } from '../markets/stats';

/** True once the element is within a screen of the viewport (at once where IntersectionObserver does not exist, such as in tests). */
export function useNearScreen(ref: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (near || !el) return;
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [near, ref]);
  return near;
}

export type Loaded<T> = { status: 'idle' | 'loading' } | { status: 'ready'; value: T } | { status: 'error'; error: string };

/** Runs `load` once `enabled` turns true and the key is set; a new key loads again. */
function useLoaded<T>(enabled: boolean, key: string | null, load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<{ key: string; value: Loaded<T> } | null>(null);
  useEffect(() => {
    if (!enabled || !key) return;
    let live = true;
    load()
      .then((value) => live && setState({ key, value: { status: 'ready', value } }))
      .catch((e) => live && setState({ key, value: { status: 'error', error: e instanceof Error ? e.message : String(e) } }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);
  if (!enabled || !key) return { status: 'idle' };
  return state?.key === key ? state.value : { status: 'loading' };
}

export const useRunFile = (enabled: boolean, file: string | null) => useLoaded<Run>(enabled, file, () => loadRun(file!));
export const useWalkthrough = (enabled: boolean) => useLoaded<Walkthrough>(enabled, 'walkthrough', loadWalkthrough);
/** Hour by month average real-time price of one location-year. */
export const useHeat = (enabled: boolean, code: string, year: number) =>
  useLoaded<HourMonth>(enabled, `${code}:${year}`, () => loadPrices(code, year).then((f) => hourByMonth(gridsOf(f).rt)));
