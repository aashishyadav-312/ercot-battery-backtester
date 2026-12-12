import { describe, expect, it } from 'vitest';
import { layoutDots, niceAxis, tween } from './dots';

describe('layoutDots', () => {
  it('stacks dots that share a column and never overlaps two dots', () => {
    const l = layoutDots([10, 10.5, 11, 40], 4);
    expect(l.dots.map((d) => d.stack)).toEqual([0, 1, 2, 0]);
    expect(l.tallest).toBe(3);
    const seen = new Set(l.dots.map((d) => `${d.x}:${d.stack}`));
    expect(seen.size).toBe(4);
  });
  it('puts a dot in the middle of its column', () => {
    expect(layoutDots([0], 4).dots[0].x).toBe(4);
  });
  it('shrinks the dots when a stack would be too tall', () => {
    const xs = Array.from({ length: 100 }, () => 50);
    const l = layoutDots(xs, 4, 150);
    expect(l.radius).toBeLessThan(4);
  });
});

describe('niceAxis', () => {
  it('widens to whole steps and lists the ticks', () => {
    const a = niceAxis(0, 47, 5);
    expect(a.lo).toBe(0);
    expect(a.hi).toBeGreaterThanOrEqual(47);
    expect(a.ticks[0]).toBe(0);
    expect(a.ticks[a.ticks.length - 1]).toBe(a.hi);
  });
});

describe('tween', () => {
  const from = { x: 0, y: -100 };
  const to = { x: 0, y: 50 };
  it('waits for its delay, then falls to its place and fades in', () => {
    expect(tween('fall', from, to, 0, 200, 600)).toEqual({ x: 0, y: -100, opacity: 0 });
    const mid = tween('fall', from, to, 500, 200, 600);
    expect(mid.y).toBeGreaterThan(-100);
    expect(mid.y).toBeLessThan(50);
    expect(tween('fall', from, to, 900, 200, 600)).toEqual({ x: 0, y: 50, opacity: 1 });
  });
  it('shifts from the old place to the new one', () => {
    const s = tween('shift', { x: 10, y: 10 }, { x: 110, y: 30 }, 1000, 0, 500);
    expect(s).toEqual({ x: 110, y: 30, opacity: 1 });
    expect(tween('shift', { x: 10, y: 10 }, { x: 110, y: 30 }, 0, 0, 500).x).toBe(10);
  });
});
