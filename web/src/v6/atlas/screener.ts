// Screener columns beyond the all-node file: county, nearest city and the storage within 25 km of each node.
import { nearbyBatteries, type BatteryUnit } from '../../v5/nearby';
import { nearestPlace } from '../../v4/geo/place';
import type { NodeIndex, Place } from '../../v4/geo/types';
import type { NodeRec } from '../../data/types';

/** Radius of the storage columns, in km. */
export const STORAGE_KM = 25;

export interface Context {
  /** `data/v4/geo/node_index.json`: county and nearest city of every node. Null when it did not load. */
  index: NodeIndex | null;
  places: Place[] | null;
  batteries: readonly BatteryUnit[] | null;
}
export const NO_CONTEXT: Context = { index: null, places: null, batteries: null };

export interface Extra {
  county: string | null;
  city: string | null;
  /** Operating and planned MW within STORAGE_KM; null when the node is not placed or the batteries file did not load. */
  operatingMw: number | null;
  plannedMw: number | null;
}

/** County, nearest city and nearby storage for one node. County comes from the node file when it has one, else from the geo index. */
export function extraFor(n: NodeRec, ctx: Context): Extra {
  const geo = ctx.index?.[n.code];
  const placed = n.lat != null && n.lon != null;
  let city: string | null = geo?.nearestCity ?? null;
  if (!city && placed && ctx.places) city = nearestPlace(ctx.places, n.lat!, n.lon!)?.place.name ?? null;
  const near = placed && ctx.batteries ? nearbyBatteries(ctx.batteries, n.lat!, n.lon!, STORAGE_KM) : null;
  return { county: n.county ?? geo?.county ?? null, city, operatingMw: near ? near.operatingMw : null, plannedMw: near ? near.plannedMw : null };
}

/** The filter box: matches the node code, county, nearest city, load zone or hub, ignoring case, spaces and underscores. */
export function matchesFilter(n: NodeRec, e: Extra, text: string): boolean {
  const q = text.trim().toLowerCase();
  if (!q) return true;
  const flat = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[_\s]+/g, '');
  const fq = flat(q);
  return [n.code, e.county, e.city, n.lz, n.hub, n.sub].some((s) => flat(s).includes(fq));
}
