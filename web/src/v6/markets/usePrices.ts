import { useEffect, useState } from 'react';
import { loadPrices } from '../prices';
import { gridsOf, type Grid } from './stats';

export interface PriceGrids { rt: Grid; da: Grid }

export type GridState =
  | { status: 'loading' }
  | { status: 'ready'; grids: PriceGrids }
  | { status: 'error'; error: string };

/**
 * Real-time and day-ahead prices of one location-year, with the local calendar worked out, limited to a date range. `code` null loads
 * nothing. While a new place loads, the state reads `loading`, so a chart never shows one place's prices under another's name.
 */
export function useGrids(code: string | null, year: number, from?: string, to?: string): GridState {
  const key = code ? `${code}:${year}:${from ?? ''}:${to ?? ''}` : '';
  const [state, setState] = useState<{ key: string; value: GridState }>({ key: '', value: { status: 'loading' } });
  useEffect(() => {
    if (!code) return;
    let live = true;
    loadPrices(code, year)
      .then((f) => live && setState({ key, value: { status: 'ready', grids: gridsOf(f, from, to) } }))
      .catch((e) => live && setState({ key, value: { status: 'error', error: e instanceof Error ? e.message : String(e) } }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return key && state.key === key ? state.value : { status: 'loading' };
}
