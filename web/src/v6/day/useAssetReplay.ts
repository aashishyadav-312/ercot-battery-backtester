// Day replay with `asset=<ID>` (V8 Step 4): what the page needs to lay one battery's actual day over the optimal one. The battery's
// file gives its node, size and daily estimates; fleet/index.json says which months still have 15-minute output; the month's output
// file holds the telemetry. Nothing here runs a solver.
import { useMemo } from 'react';
import { ID_RE, outputMonths, useAssetFile, useFleetIndex, useOutputFile, type AssetFile, type OutputFile } from '../../v8/fleet/assetData';
import { bestActualDays, replayDates, windowRange } from '../../v8/fleet/assetModel';

/** The `asset` in an address query, when it is a safe resource id. */
export function assetParam(query: string): string | null {
  const v = new URLSearchParams(query).get('asset');
  return v && ID_RE.test(v) ? v : null;
}

export interface AssetReplay {
  /** 'off' when the address has no asset. 'error' when its file cannot be read: the page then falls back to a plain replay. */
  status: 'off' | 'loading' | 'ready' | 'error';
  asset?: AssetFile;
  /** Days that can be replayed against actual output, ascending. */
  dates: string[];
  best: { date: string; revenue: number }[];
  range: { first: string; last: string } | null;
  output: OutputFile | null;
  outputState: 'idle' | 'loading' | 'ready' | 'missing';
  /** The months the fleet files cover (for the "no actual output" reason). */
  index: { months: string[] } | null;
}

export function useAssetReplay(id: string | null, date: string | null): AssetReplay {
  const file = useAssetFile(id);
  const index = useFleetIndex(!!id);
  const months = index.data?.months ?? null;
  const idx = useMemo(() => (months ? { months } : null), [months]);
  const month = date ? date.slice(0, 7) : null;
  const inWindow = !!month && outputMonths(idx).includes(month);
  const out = useOutputFile(inWindow ? id : null, inWindow ? month : null);
  const asset = file.data;
  const dates = useMemo(() => (asset ? replayDates(asset, idx) : []), [asset, idx]);
  const best = useMemo(() => (asset ? bestActualDays(asset, dates) : []), [asset, dates]);
  const range = useMemo(() => windowRange(idx), [idx]);
  const status: AssetReplay['status'] = !id ? 'off' : file.status === 'missing' ? 'error' : file.status === 'ready' && index.status !== 'loading' && index.status !== 'idle' ? 'ready' : 'loading';
  return { status, asset, dates, best, range, output: out.data ?? null, outputState: out.status, index: idx };
}
