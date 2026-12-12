// Screener columns beyond the all-node file: county, nearest city and the batteries within 50 miles of each node (operating, planned, queue).
import { nearby, type BatteryUnit } from '../../v7/assets/nearby';
import { DEFAULT_RADIUS_MILES } from '../../v7/assets/config';
import { nearestPlace } from '../../v4/geo/place';
import type { NodeIndex, Place } from '../../v4/geo/types';
import type { NodeRec } from '../../data/types';

/** Radius of the storage columns, in miles (V7 plan: 50). */
export const STORAGE_MILES = DEFAULT_RADIUS_MILES;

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
  /** MW within STORAGE_MILES by status; null when the node is not placed or the batteries file did not load. Queue is every ERCOT queue project, signed or not. */
  operatingMw: number | null;
  plannedMw: number | null;
  queueMw: number | null;
  /** Of the planned and queued MW, the part with a signed interconnection agreement. */
  signedMw: number | null;
}

/** Planned plus queued MW: "coming". Null when either is unknown. */
export const comingMw = (e: Pick<Extra, 'plannedMw' | 'queueMw'>): number | null => (e.plannedMw == null || e.queueMw == null ? null : e.plannedMw + e.queueMw);

/** County, nearest city and nearby storage for one node. County comes from the node file when it has one, else from the geo index. */
export function extraFor(n: NodeRec, ctx: Context): Extra {
  const geo = ctx.index?.[n.code];
  const placed = n.lat != null && n.lon != null;
  let city: string | null = geo?.nearestCity ?? null;
  if (!city && placed && ctx.places) city = nearestPlace(ctx.places, n.lat!, n.lon!)?.place.name ?? null;
  const near = placed && ctx.batteries ? nearby(ctx.batteries, n.lat!, n.lon!, STORAGE_MILES) : null;
  return {
    county: n.county ?? geo?.county ?? null, city,
    operatingMw: near ? near.operating.mw : null,
    plannedMw: near ? near.planned.mw : null,
    queueMw: near ? near.queue.mw : null,
    signedMw: near ? Math.round((near.planned.signed.mw + near.queue.signed.mw) * 10) / 10 : null,
  };
}

/** The filter box: matches the node code, county, nearest city, load zone or hub, ignoring case, spaces and underscores. */
export function matchesFilter(n: NodeRec, e: Extra, text: string): boolean {
  const q = text.trim().toLowerCase();
  if (!q) return true;
  const flat = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[_\s]+/g, '');
  const fq = flat(q);
  return [n.code, e.county, e.city, n.lz, n.hub, n.sub].some((s) => flat(s).includes(fq));
}
