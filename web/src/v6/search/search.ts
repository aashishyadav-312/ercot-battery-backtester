// The global search, as pure functions: what a typed query finds, and the address each action opens.
// Finds locations (nodes, hubs, load zones) by code, counties and cities (the Atlas place search), "lat, lon", and pages by name.
import { buildSearchIndex, inTexas, parseLatLon, searchSites, type SearchIndex } from '../../v4/geo/search';
import { siteHash } from '../../v5/siteTarget';
import { reportHash } from '../../v7/nodes/links';
import { TABS, pathOf, type RoutedPage } from '../../shell/route';
import { describeLocation, type CatalogLocation } from '../scenario/catalog';
import { scenarioQuery } from '../scenario/scenario';

export interface SearchAction {
  label: string;
  href: string;
}
export interface SearchResult {
  id: string;
  group: 'Locations' | 'Places' | 'Pages';
  label: string;
  sub: string;
  /** The first action is the default: Enter runs it. */
  actions: SearchAction[];
}
export interface SearchData {
  locations: CatalogLocation[];
  places: SearchIndex | null;
}
export { buildSearchIndex };

const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
const KIND_ORDER = { hub: 0, zone: 1, node: 2 } as const;

/** Most rows each group shows. */
export const GROUP_LIMIT = { Locations: 6, Places: 5, Pages: 4 } as const;

/** Rank a code against the typed text: exact 0, starts with 1, contains 2, no match -1. Case, spaces and underscores do not matter. */
function rankCode(code: string, q: string): number {
  const c = flat(code);
  if (c === q) return 0;
  if (c.startsWith(q)) return 1;
  return c.includes(q) ? 2 : -1;
}

/** `#/battery?...` with the place changed and everything else in the scenario kept. */
export function withLocation(query: string, code: string): string {
  const q = new URLSearchParams(query);
  q.set('loc', code);
  return scenarioQuery(q.toString());
}

export function locationActions(code: string, query: string): SearchAction[] {
  return [
    { label: 'Open report', href: reportHash(code, { durationH: Number(new URLSearchParams(query).get('dur')) || null }) },
    { label: 'Run a battery', href: `#/battery?${withLocation(query, code)}` },
    { label: 'Show on map', href: `#/nodes?${new URLSearchParams({ loc: code })}` },
    { label: 'Prices', href: `#/market?${withLocation(query, code)}` },
  ];
}

/** A county, city or point opens the report of the nearest node that has one (`#/site` finds it), naming the place on top. */
export function placeActions(lat: number, lon: number, place?: string): SearchAction[] {
  return [
    { label: 'Open report', href: siteHash(lat, lon, place) },
    { label: 'Show on map', href: `#/nodes?${new URLSearchParams({ lat: lat.toFixed(4), lon: lon.toFixed(4) })}` },
  ];
}

interface PageEntry { page: RoutedPage; label: string; names: string[] }
/** Other names for a page that a visitor might still type. */
const ALIASES: Partial<Record<RoutedPage, string[]>> = {
  studio: ['studio', 'revenue', 'custom'], atlas: ['atlas', 'map', 'screener'], report: ['node report', 'site report'], prices: ['markets', 'live', 'today'], track: ['research', 'findings', 'trends', 'accuracy', 'hit rate'],
  learn: ['basics', 'site guide', 'about', 'author', 'contact', 'learn'], method: ['limits'], fleet: ['fleet scorecard', 'scorecard', 'batteries', 'operators'],
  largeLoad: ['large load', 'data center', 'data centre', 'sizer', '4cp', 'curtailment', 'backup power'],
};
/** Every page a visitor can open, with the names they might type: its own label, its tab's, and a few old names. */
export const PAGE_ENTRIES: PageEntry[] = TABS.flatMap((t) =>
  t.views.filter((v) => !v.hidden).map((v, i): PageEntry => {
    const label = i === 0 ? t.label : `${t.label} · ${v.label}`;
    const names = [flat(label), flat(v.label), ...(i === 0 ? [flat(t.label)] : []), ...(ALIASES[v.page] ?? []).map(flat)];
    return { page: v.page, label, names: [...new Set(names)] };
  }),
);

const pageResult = (e: PageEntry): SearchResult => ({ id: `page:${e.page}`, group: 'Pages', label: e.label, sub: 'Page', actions: [{ label: 'Go to page', href: `#/${pathOf(e.page)}` }] });

function pageResults(q: string): SearchResult[] {
  if (!q) return [];
  const scored = PAGE_ENTRIES
    .map((e) => ({ e, r: Math.min(...e.names.map((n) => rankCode(n, q)).map((r) => (r < 0 ? 99 : r))) }))
    .filter((x) => x.r < 99);
  scored.sort((a, b) => a.r - b.r);
  return scored.map((x) => pageResult(x.e));
}

/** What the search finds for a typed query. `scenario` is the query now in the address, so Studio and Prices links keep the battery. */
export function runSearch(raw: string, data: SearchData, scenario = ''): SearchResult[] {
  const text = raw.trim();
  if (!text) return [];

  // "30.2, -97.7": one point, whatever else matches.
  const ll = parseLatLon(text);
  if (ll) {
    const sub = inTexas(ll.lat, ll.lon) ? 'Point' : 'Outside Texas';
    return [{ id: `ll:${ll.lat},${ll.lon}`, group: 'Places', label: `${ll.lat}, ${ll.lon}`, sub, actions: inTexas(ll.lat, ll.lon) ? placeActions(ll.lat, ll.lon) : [] }];
  }

  const q = flat(text);
  const out: SearchResult[] = [];

  const locs = data.locations
    .map((l) => ({ l, r: rankCode(l.code, q) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || KIND_ORDER[a.l.kind] - KIND_ORDER[b.l.kind] || (a.l.code < b.l.code ? -1 : 1))
    .slice(0, GROUP_LIMIT.Locations);
  for (const { l } of locs) out.push({ id: `loc:${l.code}`, group: 'Locations', label: l.code, sub: describeLocation(l), actions: locationActions(l.code, scenario) });

  if (data.places) {
    for (const h of searchSites(data.places, text, GROUP_LIMIT.Places)) {
      out.push({ id: `place:${h.kind}:${h.label}`, group: 'Places', label: h.label, sub: h.sub, actions: placeActions(h.lat, h.lon, h.label) });
    }
  }
  out.push(...pageResults(q).slice(0, GROUP_LIMIT.Pages));
  return out;
}

/** The pages offered before anything is typed: the first view of each tab. */
export function suggestedPages(): SearchResult[] {
  return TABS.map((t) => pageResult(PAGE_ENTRIES.find((e) => e.page === t.views[0].page)!));
}
