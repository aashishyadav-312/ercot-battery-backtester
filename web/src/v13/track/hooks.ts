// Data hooks for Market > Track record. Each file is read once for the whole app (loadLive caches it).
import { useEffect, useMemo, useState } from 'react';
import { useReducedMotion } from '@mantine/hooks';
import { useLive } from '../../v7/data/live';
import { REVEAL_STEP_MS, TRACK_BACKTEST_PATH, TRACK_INDEX_PATH, TRACK_SCORES_PATH, trackMonthPath } from './config';
import { parseBacktest, parseIndex, parsePublished, parseScores, type PublishedMonth, type PublishedRef, type ScoreRow, type TrackIndex } from './model';

export type TrackState =
  | { status: 'loading' }
  | { status: 'missing'; reason: string }
  | { status: 'ready'; index: TrackIndex; next: { ref: PublishedRef; month: PublishedMonth } | null; backtest: ScoreRow[]; scores: ScoreRow[] };

export function useTrack(): TrackState {
  const idx = useLive<unknown>(TRACK_INDEX_PATH);
  const index = useMemo(() => (idx.data === undefined ? null : parseIndex(idx.data)), [idx.data]);
  const ref = useMemo(() => (index ? [...index.published].sort((a, b) => a.month.localeCompare(b.month)).at(-1) ?? null : null), [index]);
  const pub = useLive<unknown>(ref ? trackMonthPath(ref.file) : null);
  const bt = useLive<unknown>(index ? TRACK_BACKTEST_PATH : null);
  const sc = useLive<unknown>(index ? TRACK_SCORES_PATH : null);
  return useMemo<TrackState>(() => {
    if (idx.loading) return { status: 'loading' };
    if (idx.error || !index) return { status: 'missing', reason: idx.error ?? 'The file is not a track record index.' };
    if (pub.loading || bt.loading || sc.loading) return { status: 'loading' };
    const month = pub.data === undefined ? null : parsePublished(pub.data);
    return {
      status: 'ready', index,
      next: ref && month ? { ref, month } : null,
      backtest: bt.data === undefined ? [] : parseBacktest(bt.data),
      scores: sc.data === undefined ? [] : parseScores(sc.data),
    };
  }, [idx.loading, idx.error, index, pub.loading, pub.data, bt.loading, bt.data, sc.loading, sc.data, ref]);
}

/**
 * How many months are shown: they appear one at a time on first view, and `replay()` plays them again. With reduced motion every month is
 * drawn at once.
 */
export function useReveal(total: number): { shown: number; replay: () => void; playing: boolean } {
  const reduce = useReducedMotion();
  const [run, setRun] = useState(0);
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (reduce || total === 0) return;
    setCount(0);
    const id = window.setInterval(() => setCount((c) => (c >= total ? c : c + 1)), REVEAL_STEP_MS);
    return () => window.clearInterval(id);
  }, [reduce, total, run]);
  const shown = reduce ? total : Math.min(count, total);
  return { shown, replay: () => setRun((r) => r + 1), playing: !reduce && shown < total };
}
