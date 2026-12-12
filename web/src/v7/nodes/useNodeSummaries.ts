// Loads every year on file for one battery length (the files are cached, and the selected one is already loaded), then works out the
// premium, years in the top quarter and the plan range of each node. The cheap part (premium, years) is ready at once; the ranges
// arrive a second or two later, in slices, and `progress` says how far they are.
import { useEffect, useMemo, useState } from 'react';
import type { NodesFile } from '../../data/types';
import type { AtlasFile } from '../../v6/atlas/years';
import { loadAtlasFile } from './runFiles';
import { computeRanges, summarize, type NodeSummary, type RangeFn, type RangeValues, type YearFile } from './summary';
import { planRange } from './planRange';

export interface NodeSummaries {
  /** Null until every year has been read. */
  summary: ReadonlyMap<string, NodeSummary> | null;
  /** Null until every node's range is done. */
  ranges: ReadonlyMap<string, RangeValues | null> | null;
  /** Share of nodes with a range worked out, 0 to 1. */
  progress: number;
  /** The years that were read (those with a file for this length). */
  years: number[];
}

const NONE: NodeSummaries = { summary: null, ranges: null, progress: 0, years: [] };

/** All years on file for `durationH`. A year whose file fails to load is left out. The selected file is passed so it is not read twice. */
async function loadYears(files: readonly AtlasFile[], durationH: number, current: { year: number; file: NodesFile }): Promise<YearFile[]> {
  const same = files.filter((f) => f.durationH === durationH);
  const loaded = await Promise.all(same.map(async (f): Promise<YearFile | null> => {
    if (f.year === current.year) return { year: f.year, file: current.file };
    try { return { year: f.year, file: await loadAtlasFile(f) }; } catch { return null; }
  }));
  return loaded.filter((x): x is YearFile => !!x).sort((a, b) => a.year - b.year);
}

export function useNodeSummaries(
  files: readonly AtlasFile[], current: NodesFile, enabled = true, range: RangeFn = planRange,
): NodeSummaries {
  const year = current.meta.year;
  const durationH = current.meta.duration_h;
  const [state, setState] = useState<{ key: string; summary: NodeSummaries['summary']; ranges: Map<string, RangeValues | null>; progress: number; years: number[] } | null>(null);
  const key = `${year}:${durationH}:${files.length}:${enabled}`;
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void loadYears(files, durationH, { year, file: current }).then(async (yf) => {
      if (!live) return;
      const summary = summarize(yf, year);
      setState({ key, summary, ranges: new Map(), progress: 0, years: yf.map((f) => f.year) });
      const ranges = await computeRanges(yf, year, range, {
        isCancelled: () => !live,
        onSlice: (done, total) => {
          if (live) setState((s) => (s && s.key === key ? { ...s, progress: done / total } : s));
        },
      });
      if (live) setState({ key, summary, ranges, progress: 1, years: yf.map((f) => f.year) });
    });
    return () => { live = false; };
    // `current` is the file for (year, duration): it changes only with them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, range]);
  return useMemo(() => (state && state.key === key ? { summary: state.summary, ranges: state.progress >= 1 ? state.ranges : null, progress: state.progress, years: state.years } : NONE), [state, key]);
}
