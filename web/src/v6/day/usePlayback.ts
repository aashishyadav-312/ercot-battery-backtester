// The cursor of the Day replay: a position in the day's intervals that a play button moves across the day in about ten
// seconds and a scrubber moves by hand. The float position lives in a ref; the state holds the interval it is in, so the page
// re-renders about ten times a second (once per interval), not on every animation frame.
import { useCallback, useEffect, useRef, useState } from 'react';
import { advanceCursor } from './dayModel';

export const PLAY_MS = 10_000;

export function usePlayback(count: number, playMs = PLAY_MS) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const pos = useRef(0);
  const frame = useRef(0);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const tick = (now: number) => {
      const r = advanceCursor(pos.current, now - last, count, playMs);
      last = now;
      pos.current = r.cursor;
      setIndex(Math.round(r.cursor));
      if (r.done) setPlaying(false);
      else frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [playing, count, playMs]);

  const seek = useCallback((i: number) => {
    pos.current = Math.min(Math.max(0, i), Math.max(0, count - 1));
    setIndex(Math.round(pos.current));
  }, [count]);
  const play = useCallback(() => {
    if (pos.current >= count - 1) seek(0);
    setPlaying(true);
  }, [count, seek]);
  const pause = useCallback(() => setPlaying(false), []);
  /** Back to the start of the day, stopped. */
  const reset = useCallback(() => { setPlaying(false); seek(0); }, [seek]);
  return { index, playing, play, pause, seek, reset };
}
