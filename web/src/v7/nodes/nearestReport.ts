// "Nearest node with a report" for a county, city or point: what `#/site?lat=&lon=` and the search results open.
import { haversineKm, nearestNodes } from '../../v4/geo/nearest';
import type { NodeIndex } from '../../v4/geo/types';
import { loadLive } from '../data/live';
import { KM_PER_MILE } from '../assets/config';

/** Codes that have a file in `reports/nodes/` (`reports/index.json`). Null when the index is not published, so the nearest located node is used. */
export function parseReportCodes(raw: unknown): Set<string> | null {
  const codes = raw && typeof raw === 'object' ? (raw as { codes?: unknown }).codes : null;
  return Array.isArray(codes) ? new Set(codes.filter((c): c is string => typeof c === 'string')) : null;
}
export const loadReportCodes = (): Promise<Set<string> | null> => loadLive<unknown>('reports/index.json').then(parseReportCodes, () => null);

export interface NearestReport { code: string; miles: number }

/** The closest located resource node that has a report (any located node when `codes` is null). Null when none. Miles are great-circle, to one decimal. */
export function nearestWithReport(index: NodeIndex, codes: ReadonlySet<string> | null, lat: number, lon: number): NearestReport | null {
  const all = nearestNodes(index, lat, lon, Object.keys(index).length).nodes;
  const hit = codes ? all.find((n) => codes.has(n.code)) : all[0];
  return hit ? { code: hit.code, miles: Math.round((hit.km / KM_PER_MILE) * 10) / 10 } : null;
}

/** Miles between two points, for the callers that already have the node's position. */
export const milesBetween = (lat1: number, lon1: number, lat2: number, lon2: number): number => haversineKm(lat1, lon1, lat2, lon2) / KM_PER_MILE;
