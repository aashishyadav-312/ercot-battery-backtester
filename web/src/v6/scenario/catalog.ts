// Every place a battery can be run, for the picker and the search: the locations that have price files (v6/prices), with the
// load zone and county where known (data/v4/geo/node_index.json). The county file is optional; without it the rows just have no county.
import { useEffect, useState } from 'react';
import { listLocations, type PriceLocation } from '../prices';
import { loadNodeIndex } from '../../v4/geo/load';

export interface CatalogLocation extends PriceLocation {
  /** County of the node, when node_index.json has it. */
  county?: string;
}

let cached: Promise<CatalogLocation[]> | null = null;

export function loadCatalog(): Promise<CatalogLocation[]> {
  cached ??= Promise.all([listLocations(), loadNodeIndex().catch(() => null)]).then(([locations, geo]) =>
    locations.map((l) => {
      const county = geo?.[l.code]?.county;
      return county ? { ...l, county } : l;
    }),
  );
  cached.catch(() => { cached = null; });
  return cached;
}

/** Tests only. */
export function resetCatalogForTests() { cached = null; }

/**
 * The catalog once it has loaded; null before that, and an empty list if the price index cannot be read. With `enabled` false it
 * waits: the search panel sits on every page and passes false until it opens, so a first load does not fetch the node index.
 */
export function useCatalog(enabled = true): CatalogLocation[] | null {
  const [list, setList] = useState<CatalogLocation[] | null>(null);
  useEffect(() => {
    if (!enabled || list) return;
    let live = true;
    loadCatalog().then((l) => live && setList(l)).catch(() => live && setList([]));
    return () => { live = false; };
  }, [enabled, list]);
  return list;
}

/** One line under a location's code: "Load zone LZ_HOUSTON · Harris County". */
export function describeLocation(l: CatalogLocation): string {
  const parts: string[] = [];
  if (l.kind === 'hub') parts.push('Trading hub');
  else if (l.kind === 'zone') parts.push('Load zone');
  else if (l.zone) parts.push(l.zone);
  if (l.county) parts.push(`${l.county} County`);
  return parts.join(' · ');
}

/** True when the typed text matches the code (ignoring case and underscores), the load zone or the county. */
export function matchesLocation(l: CatalogLocation, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const flat = (s: string) => s.toLowerCase().replace(/[_\s]+/g, '');
  const fq = flat(q);
  return flat(l.code).includes(fq) || (!!l.zone && flat(l.zone).includes(fq)) || (!!l.county && l.county.toLowerCase().includes(q));
}
