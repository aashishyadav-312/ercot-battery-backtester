// The four small charts on Home's "Pick a tool" cards. Plain SVG drawn from data, with the page's tokens, so Home does not load the
// chart library. Each has a text label for screen readers; the numbers are also on the tool a card opens.
import type { HourMonth } from '../markets/stats';
import { matrixRange } from '../markets/stats';
import { MONTHS, usd } from '../../data/format';
import type { NodeRec, WalkDay } from '../../data/types';

const W = 240;
const H = 96;

/** Atlas: the five best nodes as bars, longest first. */
export function NodeBars({ nodes }: { nodes: NodeRec[] }) {
  const max = Math.max(1e-9, ...nodes.map((n) => n.rev));
  const row = H / Math.max(1, nodes.length);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Top ${nodes.length} nodes by revenue: ${nodes.map((n) => `${n.code} ${usd(n.rev, 1)}`).join(', ')}`} data-testid="mini-atlas" width="100%" height={H}>
      {nodes.map((n, i) => (
        <g key={n.code}>
          <rect x={0} y={i * row + 3} width={Math.max(2, (n.rev / max) * (W - 76))} height={row - 7} rx={3} fill="var(--chart-green)" data-code={n.code} />
          <text x={Math.max(2, (n.rev / max) * (W - 76)) + 6} y={i * row + row / 2 + 4} fontSize={10} fill="var(--muted)" fontFamily="var(--mantine-font-family-monospace)">{usd(n.rev, 0)}</text>
        </g>
      ))}
    </svg>
  );
}

/** Studio: revenue by month as columns. */
export function MonthBarsMini({ values }: { values: { month: number; value: number | null }[] }) {
  const max = Math.max(1e-9, ...values.map((v) => v.value ?? 0));
  const gap = 4;
  const w = (W - gap * (values.length - 1)) / Math.max(1, values.length);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Revenue by month, ${values.map((v) => `${MONTHS[v.month - 1]} ${usd(v.value, 1)}`).join(', ')} dollars per kW`} data-testid="mini-studio" width="100%" height={H}>
      {values.map((v, i) => {
        const h = Math.max(0, ((v.value ?? 0) / max) * (H - 14));
        return <rect key={v.month} x={i * (w + gap)} y={H - 12 - h} width={w} height={h} rx={2} fill="var(--chart-blue)" data-month={v.month} />;
      })}
      <line x1={0} x2={W} y1={H - 11} y2={H - 11} stroke="var(--line-2)" />
    </svg>
  );
}

/** Day replay: the real-time price as a line, and what the battery did as bars below (charge) and above (discharge) the line of zero. */
export function DayMini({ day }: { day: WalkDay }) {
  const n = day.price.length;
  const top = 58; // the price panel is the upper 58 px, the battery panel the rest
  const pMax = Math.max(1e-9, ...day.price);
  const pMin = Math.min(0, ...day.price);
  const x = (i: number) => (i / Math.max(1, n - 1)) * W;
  const y = (p: number) => 4 + (1 - (p - pMin) / (pMax - pMin || 1)) * (top - 8);
  const line = day.price.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p).toFixed(1)}`).join('');
  const mMax = Math.max(1e-9, ...day.net_mw.map(Math.abs));
  const mid = top + (H - top) / 2;
  const bw = W / n;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Best day, ${day.date}: real-time price and what the battery did, charging in the low-price hours and discharging in the high-price hours`} data-testid="mini-day" width="100%" height={H}>
      <path d={line} fill="none" stroke="var(--text)" strokeWidth={1.4} />
      <line x1={0} x2={W} y1={mid} y2={mid} stroke="var(--line-2)" />
      {day.net_mw.map((mw, i) => {
        if (!mw) return null;
        const h = (Math.abs(mw) / mMax) * ((H - top) / 2 - 2);
        return <rect key={i} x={i * bw} y={mw > 0 ? mid - h : mid} width={Math.max(1, bw - 0.4)} height={h} fill={mw > 0 ? 'var(--chart-orange)' : 'var(--chart-blue)'} data-kind={mw > 0 ? 'discharge' : 'charge'} />;
      })}
    </svg>
  );
}

/** Markets: average price by month (rows) and hour (columns). Darker is dearer. */
export function HeatMini({ m }: { m: HourMonth }) {
  const { min, max } = matrixRange(m);
  const cw = W / 24;
  const ch = H / 12;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Average price by month and hour of day, January at the top and December at the bottom, midnight at the left" data-testid="mini-markets" width="100%" height={H}>
      {m.map((row, mi) => row.map((v, h) => {
        if (v == null) return null;
        const t = max > min ? Math.max(0, Math.min(1, (v - min) / (max - min))) : 0;
        return <rect key={`${mi}-${h}`} x={h * cw} y={mi * ch} width={cw + 0.3} height={ch + 0.3} fill="var(--chart-orange)" fillOpacity={0.08 + 0.92 * t} />;
      }))}
    </svg>
  );
}
