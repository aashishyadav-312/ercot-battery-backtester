// The second location of Markets > Prices, `b` in the address, and the page's own address edits.
import { pathOf, resolveHash } from '../../shell/route';
import { ZONE_HUB } from './config';
import type { CatalogLocation } from '../scenario/catalog';

const CODE = /^[A-Za-z0-9_.-]+$/;

/**
 * The hub a location settles against, as the default second location: the hub of a node's load zone (node_index.json names it;
 * the zone table in config.ts is the fallback). A hub has none: it is the reference, so there is nothing to compare it to.
 */
export function defaultBasisHub(code: string, catalog: CatalogLocation[] | null, geoHub?: string | null): string | null {
  if (code.startsWith('HB_')) return null;
  if (geoHub) return geoHub;
  const own = catalog?.find((l) => l.code === code);
  const zone = own?.kind === 'zone' ? own.code : own?.zone;
  return (zone && ZONE_HUB[zone]) || (ZONE_HUB[code] ?? null);
}

/**
 * The second location for this address. `b=CODE` names it. `b=` (empty) means the visitor chose none. A missing `b` falls back to
 * the default. A second location equal to the first compares nothing, so it counts as none.
 */
export function readBasis(query: string, location: string, defaultHub: string | null): string | null {
  const q = new URLSearchParams(query);
  const raw = q.has('b') ? q.get('b') : defaultHub;
  return raw && CODE.test(raw) && raw !== location ? raw : null;
}

/** Set or remove one address parameter of the page that is open, keeping the rest. An empty string is kept as `key=`. */
export function writeParam(key: string, value: string | null): void {
  const route = resolveHash(window.location.hash);
  const q = new URLSearchParams(route.query);
  if (value === null) q.delete(key);
  else q.set(key, value);
  window.location.hash = `#/${pathOf(route.page)}?${q}`;
}
