// Quantile dot plot: each row is 100 dots, each dot one resampled year, stacked into columns by $/kW-yr. The dots fall into place on
// first view and glide to new places when the what-if changes. With reduced motion they are drawn in place. Pure SVG, no chart library.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useComputedColorScheme } from '@mantine/core';
import { chartColors } from '../../theme/chartColors';
import { usd } from '../../data/format';
import { MOTION, PLOT, STYLE } from './config';
import { layoutDots, niceAxis, tween } from './dots';

export interface PlotRow {
  id: string;
  title: string;
  /** Quieter second part of the title ("2024 to 2026"). */
  note?: string;
  /** Which chart colour the dots take. */
  tone: 'plan' | 'foresight' | 'hub';
  /** One value per dot, ascending. */
  values: number[];
  p90: number;
  p50: number;
  p10: number;
  /** The years that actually happened, drawn as labelled ticks. */
  past: { year: number; value: number }[];
  ghost?: boolean;
}

interface Props {
  rows: PlotRow[];
  /** True while a what-if reruns: the dots stay where they were, faded. */
  dimmed?: boolean;
  /** Changing this plays the fall again. */
  replayKey?: number;
  label: string;
  /** Text of the first row's P90 label ("P90 (downside)"): the long names show on the first row only. */
  longLabels?: boolean;
}

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const FALL_HEIGHT = 90;

interface Target { key: string; row: number; x: number; y: number }

export function DotPlot({ rows, dimmed = false, replayKey = 0, label, longLabels = true }: Props) {
  const scheme = useComputedColorScheme('light');
  const colors = useMemo(() => chartColors(scheme), [scheme]);
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setWidth(Math.round(el.getBoundingClientRect().width));
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const W = Math.max(280, width || 640);
  const radius = W < PLOT.narrowBelow ? PLOT.radius.narrow : PLOT.radius.wide;
  const plotW = W - PLOT.left - PLOT.right;

  const geo = useMemo(() => {
    const all = rows.flatMap((r) => [...r.values, r.p90, r.p10, ...r.past.map((p) => p.value)]);
    const axis = niceAxis(Math.min(...all), Math.max(...all), 5);
    const xOf = (v: number) => PLOT.left + ((v - axis.lo) / (axis.hi - axis.lo || 1)) * plotW;
    let y = 0;
    const laid = rows.map((r) => {
      const l = layoutDots(r.values.map((v) => xOf(v) - PLOT.left), radius);
      const stackH = l.tallest * 2 * l.radius;
      const top = y;
      const base = top + STYLE.titleH + PLOT.labelH + stackH;
      y = base + PLOT.tickH + PLOT.rowGap;
      return { row: r, l, top, base };
    });
    return { axis, xOf, laid, height: y - PLOT.rowGap + PLOT.axisH };
  }, [rows, plotW, radius]);

  const targets: Target[] = useMemo(
    () => geo.laid.flatMap(({ row, l, base }, ri) => l.dots.map((d) => ({ key: `${row.id}:${d.i}`, row: ri, x: PLOT.left + d.x, y: base - l.radius - d.stack * 2 * l.radius }))),
    [geo],
  );
  // What the dots mean, without the width: a change here glides, a change of width only redraws.
  const valueSig = useMemo(() => rows.map((r) => `${r.id}:${r.values.length}:${r.p50}:${r.p90}:${r.p10}`).join('|'), [rows]);

  const circles = useRef(new Map<string, SVGCircleElement>());
  const shown = useRef(new Map<string, { x: number; y: number }>());
  const last = useRef({ sig: '', replay: -1, started: false });
  const raf = useRef(0);
  const [inView, setInView] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    const el = ref.current;
    if (inView || !el) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setInView(true); io.disconnect(); } }, { threshold: MOTION.viewShare });
    io.observe(el);
    return () => io.disconnect();
  }, [inView]);

  useLayoutEffect(() => {
    cancelAnimationFrame(raf.current);
    const put = (k: string, x: number, y: number, o: number) => {
      const c = circles.current.get(k);
      if (!c) return;
      c.setAttribute('cx', String(x));
      c.setAttribute('cy', String(y));
      c.setAttribute('opacity', String(o));
      shown.current.set(k, { x, y });
    };
    if (!inView) { targets.forEach((t) => put(t.key, t.x, t.y - FALL_HEIGHT, 0)); return; }
    const st = last.current;
    const replay = replayKey !== st.replay;
    const sameValues = st.sig === valueSig;
    st.sig = valueSig;
    st.replay = replayKey;
    const first = !st.started;
    st.started = true;
    if (reduced() || (sameValues && !replay && !first)) { targets.forEach((t) => put(t.key, t.x, t.y, 1)); return; }

    const kind = first || replay ? 'fall' : 'shift';
    const span = Math.max(1, ...targets.map((t) => t.x)) - PLOT.left;
    const each = kind === 'fall' ? MOTION.fallEach : MOTION.shiftEach;
    const total = kind === 'fall' ? MOTION.fall : MOTION.shift;
    const plan = targets.map((t) => {
      const prev = shown.current.get(t.key);
      const from = kind === 'fall' || !prev ? { x: t.x, y: t.y - FALL_HEIGHT - (t.row % 2) * 30 } : prev;
      // A fall sweeps left to right; a shift moves the middle first.
      const delay = ((t.x - PLOT.left) / span) * (total - each);
      return { t, from, delay, kind: kind === 'fall' || !prev ? ('fall' as const) : ('shift' as const) };
    });
    const t0 = performance.now();
    const step = (now: number) => {
      const elapsed = now - t0;
      for (const p of plan) {
        const v = tween(p.kind, p.from, { x: p.t.x, y: p.t.y }, elapsed, p.delay, each);
        put(p.t.key, v.x, v.y, v.opacity);
      }
      if (elapsed < total) raf.current = requestAnimationFrame(step);
    };
    step(t0);
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [targets, valueSig, inView, replayKey]);

  const tone = (t: PlotRow['tone']) => (t === 'plan' ? colors.plan : t === 'foresight' ? colors.foresight : colors.grey[1]);
  const first = geo.laid[0];
  const axisY = geo.height - PLOT.axisH;

  return (
    <div ref={ref} style={{ width: '100%' }} data-testid="dot-plot" data-width={W}>
      <svg width={W} height={geo.height} viewBox={`0 0 ${W} ${geo.height}`} role="img" aria-label={label} style={{ display: 'block', maxWidth: '100%' }}>
        {geo.axis.ticks.map((v) => (
          <line key={v} x1={geo.xOf(v)} x2={geo.xOf(v)} y1={0} y2={axisY} stroke={colors.grid} />
        ))}
        {geo.laid.map(({ row, l, top, base }) => {
          const color = tone(row.tone);
          const mTop = top + STYLE.titleH + STYLE.fontSmall + STYLE.labelRise;
          const lines: [number, string, string, 'end' | 'middle' | 'start', boolean][] = [
            [row.p90, longLabels && W >= PLOT.narrowBelow && row === first.row ? 'P90 (downside)' : 'P90', 'p90', 'end', false],
            [row.p50, 'P50', 'p50', 'middle', true],
            [row.p10, longLabels && W >= PLOT.narrowBelow && row === first.row ? 'P10 (upside)' : 'P10', 'p10', 'start', false],
          ];
          let prevX = -Infinity;
          return (
            <g key={row.id} data-testid={`row-${row.id}`} opacity={row.ghost ? STYLE.ghost : 1}>
              <text x={PLOT.left} y={top + STYLE.fontTitle} fontSize={STYLE.fontTitle} fontWeight={620} fill={colors.text}>
                {row.title}
                {row.note && <tspan fill={colors.muted} fontWeight={400}> {row.note}</tspan>}
              </text>
              <line x1={PLOT.left} x2={W - PLOT.right} y1={base} y2={base} stroke={colors.axis} />
              {lines.map(([v, name, id, wanted, strong]) => {
                // A label that would run off the plot turns to face inwards.
                const room = (name.length + STYLE.valueChars) * STYLE.charW;
                const anchor = wanted === 'end' && geo.xOf(v) - room < PLOT.left ? 'start' : wanted === 'start' && geo.xOf(v) + room > W - PLOT.right ? 'end' : wanted;
                return (
                <g key={id} data-testid={`marker-${row.id}-${id}`}>
                  <line x1={geo.xOf(v)} x2={geo.xOf(v)} y1={strong ? mTop - STYLE.labelRise + STYLE.fontSmall : mTop + STYLE.fontSmall} y2={base} stroke={strong ? colors.text : colors.muted} strokeWidth={strong ? 2 : 1} strokeDasharray={strong ? undefined : STYLE.dashed} />
                  <text x={geo.xOf(v)} y={(strong ? mTop - STYLE.labelRise : mTop) - 2} textAnchor={anchor} fontSize={STYLE.fontSmall} fill={strong ? colors.text : colors.muted} fontWeight={strong ? 620 : 500} className="tnum">
                    {name} {usd(v, 0)}
                  </text>
                </g>
                );
              })}
              <g opacity={dimmed ? STYLE.dimmed : 1} style={{ transition: 'opacity 200ms' }}>
                {l.dots.map((d) => (
                  <circle
                    key={d.i}
                    ref={(el) => { const k = `${row.id}:${d.i}`; if (el) circles.current.set(k, el); else circles.current.delete(k); }}
                    r={l.radius - PLOT.dotGap}
                    fill={color}
                    data-testid="dot"
                    data-tx={PLOT.left + d.x}
                    data-ty={base - l.radius - d.stack * 2 * l.radius}
                    opacity={0}
                  />
                ))}
              </g>
              {[...row.past].sort((a, b) => a.value - b.value).map((p) => {
                const x = geo.xOf(p.value);
                const level = x - prevX < STYLE.yearGap ? 1 : 0;
                prevX = level === 0 ? x : prevX;
                return (
                  <g key={p.year} data-testid={`past-${row.id}-${p.year}`}>
                    <title>{`${p.year}: ${usd(p.value, 0)} per kW-yr`}</title>
                    <path d={`M${x},${base + 2} l-4,7 l8,0 z`} fill={colors.text} />
                    <text x={x} y={base + STYLE.yearStagger[level] + 6} textAnchor="middle" fontSize={STYLE.fontSmall} fill={colors.muted} className="tnum">{p.year}</text>
                  </g>
                );
              })}
            </g>
          );
        })}
        <line x1={PLOT.left} x2={W - PLOT.right} y1={axisY} y2={axisY} stroke={colors.axis} />
        {geo.axis.ticks.map((v) => (
          <text key={v} x={geo.xOf(v)} y={axisY + 16} textAnchor="middle" fontSize={STYLE.fontSmall} fill={colors.muted} className="tnum">{usd(v, 0)}</text>
        ))}
      </svg>
    </div>
  );
}
