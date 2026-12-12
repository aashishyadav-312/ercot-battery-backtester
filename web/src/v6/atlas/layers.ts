// Battery layers on the map: operating and planned storage (EIA-860M) and ERCOT interconnection-queue projects (GIS report), from
// `assets/batteries.json` in the shared data. Drawn as small hollow squares sized by MW behind the node dots: solid outline for
// operating, dashed mint for planned, dashed amber for the queue.
import { project } from '../../data/home';
import { MONTHS, num } from '../../data/format';
import { STATUSES, type BatteriesFile, type BatteryStatus, type BatteryUnit } from '../../v7/assets/nearby';
import { captureText, type FleetLinks } from '../../v8/links/fleetLinks';

export type LayerStatus = BatteryStatus;
export type LayerState = Record<BatteryStatus, boolean>;
export const NO_LAYERS: LayerState = { operating: false, planned: false, queue: false };

export interface BatteryMark {
  key: string;
  x: number;
  y: number;
  /** Side of the square in map units. */
  size: number;
  status: LayerStatus;
  title: string;
  /** V8: in-app address of the battery's Fleet page, on operating batteries the scorecard knows. A click opens it. */
  href?: string;
}

/** Side of a square: grows with the square root of MW (area follows MW), between 3 and 15 map units. */
export const squareSize = (mw: number): number => Math.min(15, Math.max(3, 1.5 + 0.55 * Math.sqrt(Math.max(mw, 0))));

/** "2026-03" to "Mar 2026"; null or an odd value to "date not given". */
export function onlineLabel(online: string | null): string {
  const m = online ? /^(\d{4})-(\d{2})$/.exec(online) : null;
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return 'date not given';
  return `${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

const WHEN: Record<BatteryStatus, string> = { operating: 'online', planned: 'expected online', queue: 'projected online' };

/** Tooltip: name, MW, MWh, online month. A queue project placed at its county centre says so. */
export function unitTitle(u: BatteryUnit): string {
  const mwh = u.mwh != null ? `${num(u.mwh)} MWh` : 'MWh not given';
  const where = u.approx ? ', approximate location (county centre)' : '';
  const stage = u.status === 'queue' ? `ERCOT queue${u.ia ? ', interconnection agreement signed' : ', no interconnection agreement yet'}. ` : '';
  return `${stage}${u.name}: ${num(u.mw)} MW, ${mwh}, ${WHEN[u.status]} ${onlineLabel(u.online)}${where}`;
}

/** The squares for the switched-on layers. Larger first, so small squares are not hidden under big ones. */
export function batteryMarks(units: readonly BatteryUnit[], layers: LayerState, fleet: FleetLinks | null = null): BatteryMark[] {
  return units
    .filter((u) => layers[u.status])
    .map((u, i) => {
      const [x, y] = project(u.lon, u.lat);
      const link = fleet?.find(u) ?? null;
      const est = link ? captureText(link) : null;
      const title = link ? `${unitTitle(u)}${est ? `. Estimated ${est}` : ''}. Click to open it in Fleet.` : unitTitle(u);
      return { key: `${u.status}-${i}-${u.name}`, x, y, size: squareSize(u.mw), status: u.status, title, ...(link ? { href: link.href } : {}), mw: u.mw };
    })
    .sort((a, b) => b.mw - a.mw)
    .map(({ mw: _mw, ...m }) => m);
}

/** Totals for the legend line. */
export function layerTotals(units: readonly BatteryUnit[]): Record<LayerStatus, { count: number; mw: number }> {
  const out = Object.fromEntries(STATUSES.map((s) => [s, { count: 0, mw: 0 }])) as Record<LayerStatus, { count: number; mw: number }>;
  for (const u of units) { out[u.status].count++; out[u.status].mw += u.mw; }
  return out;
}

/** "EIA-860M, as of Oct 31, 2026; ERCOT GIS report, as of Nov 30, 2026". */
export function layerSource(f: Pick<BatteriesFile, 'sources' | 'asOf'>): string {
  const date = (iso: string | null) => {
    const [y, m, d] = (iso ?? '').split('-').map(Number);
    return y && m && d ? `${MONTHS[m - 1]} ${d}, ${y}` : iso ?? 'date not given';
  };
  if (!f.sources.length) return `as of ${date(f.asOf)}`;
  return f.sources.map((s) => `${s.name}, as of ${date(s.asOf)}`).join('; ');
}
