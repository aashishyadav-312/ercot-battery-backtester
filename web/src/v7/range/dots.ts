// Layout of a quantile dot plot: pure functions, so the geometry is testable without a browser.
import { PLOT } from './config';

export interface Placed { i: number; x: number; /** 0 is the bottom of the stack. */ stack: number }
export interface RowLayout { dots: Placed[]; radius: number; /** Tallest stack, in dots. */ tallest: number }

/**
 * Stacks dots into columns: each dot goes into the column its x falls in and sits on top of the dots already there. Columns are one
 * dot wide, so dots touch but do not overlap. When the tallest column would pass `PLOT.maxStack` pixels the dots shrink.
 */
export function layoutDots(xs: number[], radius: number, maxStack: number = PLOT.maxStack): RowLayout {
  let r = radius;
  for (let attempt = 0; attempt < 8; attempt++) {
    const counts = new Map<number, number>();
    const dots = xs.map((x, i) => {
      const col = Math.floor(x / (2 * r));
      const stack = counts.get(col) ?? 0;
      counts.set(col, stack + 1);
      // Centre the dot in its column so a column of one sits on the value.
      return { i, x: col * 2 * r + r, stack };
    });
    const tallest = Math.max(1, ...counts.values());
    if (tallest * 2 * r <= maxStack || r <= PLOT.minRadius) return { dots, radius: r, tallest };
    r = Math.max(PLOT.minRadius, r * 0.85);
  }
  return layoutDots(xs, PLOT.minRadius, Infinity);
}

/** A "nice" step for about `count` ticks between lo and hi. */
export function niceStep(lo: number, hi: number, count = 5): number {
  const raw = Math.max(hi - lo, 1e-9) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const f = raw / mag;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag;
}

/** Axis from `lo` to `hi`, widened to whole steps, with its ticks. */
export function niceAxis(lo: number, hi: number, count = 5): { lo: number; hi: number; ticks: number[] } {
  const step = niceStep(lo, hi, count);
  const a = Math.floor(lo / step) * step;
  const b = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = a; v <= b + step / 2; v += step) ticks.push(Math.round(v / step) * step);
  return { lo: a, hi: b, ticks };
}

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export interface Tween { x: number; y: number; opacity: number }

/**
 * Where a dot is `elapsed` ms into an animation. Each dot waits `delay`, then travels `each` ms. A fall comes from above the plot and
 * fades in; a shift goes from where the dot was to where it now belongs.
 */
export function tween(kind: 'fall' | 'shift', from: { x: number; y: number }, to: { x: number; y: number }, elapsed: number, delay: number, each: number): Tween {
  const p = Math.min(1, Math.max(0, (elapsed - delay) / each));
  if (kind === 'fall') {
    const e = easeOutCubic(p);
    return { x: to.x, y: from.y + (to.y - from.y) * e, opacity: Math.min(1, p * 6) };
  }
  const e = easeInOutCubic(p);
  return { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, opacity: 1 };
}
