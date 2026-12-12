// Geometry for the node map: the 50-mile ring and the marks, in the same projection as the Nodes map (src/data/home.ts).
import { project, VIEW_H, VIEW_W } from '../../data/home';
import { KM_PER_MILE } from '../assets/config';
import { clampView, viewAround, viewBox, viewHeight, type View } from '../../v4/map/view';
import type { Place } from '../../v4/geo/types';
import { MAP_CITY_LABELS, MAP_VIEW_W } from './config';

/** Kilometres in one degree of latitude. */
const KM_PER_DEG = 111.32;

/** The ring around a point as an ellipse in viewBox units (the projection stretches longitude and latitude differently). */
export function ringEllipse(lat: number, lon: number, miles: number): { cx: number; cy: number; rx: number; ry: number } {
  const [cx, cy] = project(lon, lat);
  const km = miles * KM_PER_MILE;
  const east = project(lon + km / (KM_PER_DEG * Math.cos((lat * Math.PI) / 180)), lat)[0] - cx;
  const south = project(lon, lat - km / KM_PER_DEG)[1] - cy;
  return { cx, cy, rx: Math.abs(east), ry: Math.abs(south) };
}

/** Radius of a battery mark: grows with the square root of MW (area follows MW), between 1 and 4 map units. */
export const unitRadius = (mw: number): number => Math.min(4, Math.max(1, 0.7 + 0.1 * Math.sqrt(Math.max(mw, 0))));

/** A view that holds the ring with room around it, centred on the point. */
export function viewFor(lat: number, lon: number, miles: number): View {
  const ring = ringEllipse(lat, lon, miles);
  const w = Math.max(MAP_VIEW_W, ring.rx * 2 * 1.25, ((ring.ry * 2 * 1.25) * VIEW_W) / VIEW_H);
  return viewAround(lat, lon, Math.min(VIEW_W, w));
}

export { viewBox, viewHeight, clampView };

/** The biggest cities inside the view, by population. They label the map so the ring has landmarks. */
export function citiesInView(places: readonly Place[], view: View, limit: number = MAP_CITY_LABELS): { name: string; x: number; y: number }[] {
  const h = viewHeight(view.w);
  return places
    .map((p) => ({ p, xy: project(p.lon, p.lat) }))
    .filter(({ xy }) => xy[0] > view.x + 4 && xy[0] < view.x + view.w - 4 && xy[1] > view.y + 4 && xy[1] < view.y + h - 4)
    .sort((a, b) => b.p.pop - a.p.pop)
    .slice(0, limit)
    .map(({ p, xy }) => ({ name: p.name, x: xy[0], y: xy[1] }));
}

/** Sizes of the fixed marks, in viewBox units (the view is about 100 wide, so 1 unit is a few pixels). */
export const MARK = { cityHalf: 0.9, cityLabelDx: 2, cityLabelDy: 1, pulseR: 2.6, nodeR: 2, nodeLabelDx: 3.4, nodeLabelDy: 1, ringLabelGap: 1.4 } as const;

/**
 * Queue projects the file puts at one county centre sit on the same point. Spread them in a small spiral (golden angle) so each stays
 * visible; every spread mark is already "approximate location". Returns [x, y] in viewBox units, one per input, in input order.
 */
export function spreadMarks(points: readonly { x: number; y: number }[], step = 2.2): [number, number][] {
  const seen = new Map<string, number>();
  return points.map(({ x, y }) => {
    const key = `${Math.round(x * 10)}:${Math.round(y * 10)}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    if (n === 0) return [x, y];
    const a = n * 2.399963;
    const r = step * Math.sqrt(n);
    return [x + r * Math.cos(a), y + r * Math.sin(a)];
  });
}
