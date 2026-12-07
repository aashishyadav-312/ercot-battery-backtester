// Battery layers on the map: operating and planned storage from EIA-860M (data/v5/batteries/tx_batteries.json), drawn as small
// hollow squares sized by MW behind the node dots.
import { project } from '../../data/home';
import { MONTHS, num } from '../../data/format';
import type { BatteriesFile, BatteryUnit } from '../../v5/nearby';

export type LayerStatus = 'operating' | 'planned';
export interface LayerState { operating: boolean; planned: boolean }
export const NO_LAYERS: LayerState = { operating: false, planned: false };

export interface BatteryMark {
  key: string;
  x: number;
  y: number;
  /** Side of the square in map units. */
  size: number;
  status: LayerStatus;
  title: string;
}

/** Side of a square: grows with the square root of MW (area follows MW), between 3 and 15 map units. */
export const squareSize = (mw: number): number => Math.min(15, Math.max(3, 1.5 + 0.55 * Math.sqrt(Math.max(mw, 0))));

/** "2026-03" to "Mar 2026"; null or an odd value to "date not given". */
export function onlineLabel(online: string | null): string {
  const m = online ? /^(\d{4})-(\d{2})$/.exec(online) : null;
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return 'date not given';
  return `${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/** Tooltip: name, MW, MWh, online month. */
export function unitTitle(u: BatteryUnit): string {
  const mwh = u.mwh != null ? `${num(u.mwh)} MWh` : 'MWh not given';
  return `${u.name}: ${num(u.mw)} MW, ${mwh}, ${u.status === 'planned' ? 'expected online' : 'online'} ${onlineLabel(u.online)}`;
}

/** The squares for the switched-on layers. Larger first, so small squares are not hidden under big ones. */
export function batteryMarks(units: readonly BatteryUnit[], layers: LayerState): BatteryMark[] {
  return units
    .filter((u) => layers[u.status])
    .map((u, i) => {
      const [x, y] = project(u.lon, u.lat);
      return { key: `${u.status}-${i}-${u.name}`, x, y, size: squareSize(u.mw), status: u.status, title: unitTitle(u), mw: u.mw };
    })
    .sort((a, b) => b.mw - a.mw)
    .map(({ mw: _mw, ...m }) => m);
}

/** Totals for the legend line. */
export function layerTotals(units: readonly BatteryUnit[]): Record<LayerStatus, { count: number; mw: number }> {
  const out = { operating: { count: 0, mw: 0 }, planned: { count: 0, mw: 0 } };
  for (const u of units) { out[u.status].count++; out[u.status].mw += u.mw; }
  return out;
}

/** "EIA-860M, release 2026-09, as of Sep 30, 2026". */
export function layerSource(f: Pick<BatteriesFile, 'release' | 'asOf'>): string {
  const [y, m, d] = f.asOf.split('-').map(Number);
  const asOf = y && m && d ? `${MONTHS[m - 1]} ${d}, ${y}` : f.asOf;
  return `EIA-860M, release ${f.release}, as of ${asOf}`;
}
