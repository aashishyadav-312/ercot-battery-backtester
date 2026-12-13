// Routing for the shell. Pure functions only (no window access), so the redirect table is testable.
//
// Five tabs (v8): Home, Nodes, Fleet, Battery, Market, plus the Help menu in the header (the old Learn tab: Guide, Method, Glossary). Each page lives under one tab. Hash URLs are `#/<tab>[/<view>]?<query>`.
// Every earlier address (`#/nodes`, `#/battery/day`, `#/market/today`, `#/learn/site-guide`, `#/overview?loc=...`) resolves to its
// new home with the query kept as written, so shared links and bookmarks keep working.

import type { Selection } from '../data/types';

/** Pages that are a view of a tab (or the site report, which is not a view). `atlas` is the Nodes map; `studio` is Battery > Run. */
export type RoutedPage =
  | 'site' | 'watch' | 'home'
  | 'atlas' | 'report'
  | 'fleet' | 'fleetAsset'
  | 'studio' | 'day' | 'deal' | 'largeLoad'
  | 'prices' | 'track' | 'constraints'
  | 'learn' | 'method' | 'glossary';
/**
 * Pages v6 retired as views. No route opens them. The ids stay so that the card components that were built for them (and the
 * copy keyed on them) still compile; a link to one lands on the page that replaced it (`LEGACY_HOME`).
 */
export type RetiredPage = 'revenue' | 'dispatch' | 'realism' | 'map';
export type Page = RoutedPage | RetiredPage;

/** Where a retired page's address now goes. Revenue, Charging pattern and Reality check became sections of Battery; Study sites folded into the Nodes map. */
export const LEGACY_HOME: Record<RetiredPage, RoutedPage> = { revenue: 'studio', dispatch: 'studio', realism: 'studio', map: 'atlas' };
const routed = (p: Page): RoutedPage => (p in LEGACY_HOME ? LEGACY_HOME[p as RetiredPage] : (p as RoutedPage));

/** Routes from before the redesign. Their bare hash (`#/live`) is an old route that redirects to its new home. */
export type OldRoute = 'start' | 'guide' | 'map' | 'live' | 'overview' | 'revenue' | 'dispatch' | 'compare' | 'realism' | 'economics' | 'custom' | 'method' | 'about';
export const OLD_PAGES: OldRoute[] = ['start', 'guide', 'map', 'live', 'overview', 'revenue', 'dispatch', 'compare', 'realism', 'economics', 'custom', 'method', 'about'];

export type Tab = 'home' | 'nodes' | 'fleet' | 'battery' | 'market' | 'learn';

/** Where an address can land: a page, and the section of that page to scroll to (`s=`), when the old page became a section. */
interface Dest { page: RoutedPage; s?: string }

/** Where each old bare route goes. */
const REPLACED: Record<OldRoute, Dest> = {
  start: { page: 'learn' }, guide: { page: 'learn' }, map: { page: 'atlas' }, live: { page: 'prices' }, overview: { page: 'studio' },
  revenue: { page: 'studio' }, dispatch: { page: 'studio' }, realism: { page: 'studio' }, compare: { page: 'studio' }, custom: { page: 'studio' },
  economics: { page: 'deal' }, method: { page: 'method' }, about: { page: 'learn', s: 'about' },
};

/**
 * The Research tab is gone. `#/research` was Learn > Findings, then Market > Trends, and since v13 is Market > Track record (Trends was removed;
 * its one remaining chart moved there);
 * `#/research/method` is Learn > Method. The three run pages became sections of Battery. (`economics` was the very first Economics address; v11 renamed that page Deal.)
 */
const RESEARCH_VIEWS: Record<string, Dest> = {
  '': { page: 'track' }, method: { page: 'method' }, revenue: { page: 'studio' }, charging: { page: 'studio' }, dispatch: { page: 'studio' },
  reality: { page: 'studio' }, realism: { page: 'studio' }, overview: { page: 'studio' }, economics: { page: 'deal' },
};

/** Views that were removed or merged (keyed by the new tab id): the old address lands on the page that took over. */
const RETIRED_VIEWS: Partial<Record<Tab, Record<string, Dest>>> = {
  home: { live: { page: 'prices' } },
  nodes: { sites: { page: 'atlas' }, detailed: { page: 'atlas' } },
  // v11: Economics became Battery > Deal (`#/battery/economics?loc=...` keeps its query).
  battery: { custom: { page: 'studio' }, compare: { page: 'studio' }, economics: { page: 'deal' } },
  // v13: Trends was removed; its one remaining chart is on Track record (`#/market/trends?loc=...` keeps its query).
  market: { today: { page: 'prices' }, live: { page: 'prices' }, trends: { page: 'track' } },
  learn: {
    start: { page: 'learn' }, 'site-guide': { page: 'learn', s: 'site-guide' }, about: { page: 'learn', s: 'about' },
    limits: { page: 'method', s: 'limits' }, findings: { page: 'track' }, research: { page: 'track' },
  },
};
/** Learn was one long page with sections (`#/learn?s=glossary`); the sections the sub-pages took over open them. */
const LEARN_SECTION: Record<string, Dest> = { read: { page: 'learn', s: 'site-guide' }, 'left-out': { page: 'method', s: 'limits' }, glossary: { page: 'glossary' }, about: { page: 'learn', s: 'about' } };
/** Tabs that were renamed: `#/nodes/...` is `#/nodes/...`, and so on. */
const TAB_ALIAS: Record<string, Tab> = { guide: 'learn', atlas: 'nodes', studio: 'battery', markets: 'market' };
/** Views that were renamed: the old slug opens the new one. */
const VIEW_ALIAS: Partial<Record<Tab, Record<string, string>>> = { learn: { basics: '' } };

interface View {
  page: RoutedPage;
  slug: string;
  label: string;
  /** A view that needs more than the tab (the asset page needs an `id`): it has an address but no sub-navigation link and no search entry. */
  hidden?: true;
}
/** `help` marks the tab that the header shows as the Help menu instead of a tab (`#/learn...` addresses are unchanged). */
type TabDef = { tab: Tab; label: string; views: View[]; help?: true };

/** Tabs in navigation order. The first view of a tab is its default; its `slug` is empty. */
export const TABS: TabDef[] = [
  { tab: 'home', label: 'Home', views: [{ page: 'home', slug: '', label: 'Overview' }] },
  {
    tab: 'nodes', label: 'Nodes',
    views: [
      { page: 'atlas', slug: '', label: 'Map' },
      { page: 'report', slug: 'report', label: 'Report' },
    ],
  },
  {
    tab: 'fleet', label: 'Fleet',
    views: [
      { page: 'fleet', slug: '', label: 'Overview' },
      { page: 'fleetAsset', slug: 'asset', label: 'Asset', hidden: true },
    ],
  },
  {
    tab: 'battery', label: 'Battery',
    views: [
      { page: 'studio', slug: '', label: 'Run' },
      { page: 'day', slug: 'day', label: 'Day' },
      { page: 'deal', slug: 'deal', label: 'Deal' },
      { page: 'largeLoad', slug: 'large-load', label: 'Large load' },
    ],
  },
  {
    tab: 'market', label: 'Market',
    views: [
      { page: 'prices', slug: '', label: 'Prices' },
      { page: 'track', slug: 'track', label: 'Track record' },
      { page: 'constraints', slug: 'constraints', label: 'Constraints' },
    ],
  },
  {
    tab: 'learn', label: 'Help', help: true,
    views: [
      { page: 'learn', slug: '', label: 'Guide' },
      { page: 'method', slug: 'method', label: 'Method' },
      { page: 'glossary', slug: 'glossary', label: 'Glossary' },
    ],
  },
];

export const tabsFor = (): TabDef[] => TABS;
/** The tabs shown in the header's tab row: every tab except the Help menu. */
export const navTabs = (): TabDef[] => TABS.filter((t) => !t.help);
/** The views of a tab that get a sub-navigation link. */
export const visibleViews = (views: View[]): View[] => views.filter((v) => !v.hidden);

export const TAB_IDS: Tab[] = TABS.map((t) => t.tab);

/** Every page that has an address. */
export const PAGES: RoutedPage[] = ['site', 'watch', ...TABS.flatMap((t) => t.views.map((v) => v.page))];

export function tabOf(page: Page): Tab {
  const p = routed(page);
  if (p === 'site') return 'nodes'; // the site report is not a view of any tab, but the Nodes tab is the one that stays marked
  if (p === 'watch') return 'home'; // the watchlist has no tab: the header star opens it (App leaves every tab unmarked on this page)
  return TABS.find((t) => t.views.some((v) => v.page === p))!.tab;
}

export function viewsOf(tab: Tab): View[] {
  return TABS.find((t) => t.tab === tab)!.views;
}

/** Path (no leading `#/`, no query) of a page: "battery/day", "nodes". A retired page gives the path of the page that replaced it. */
export function pathOf(page: Page): string {
  const p = routed(page);
  if (p === 'site') return 'site';
  if (p === 'watch') return 'watch';
  const tab = tabOf(p);
  const v = viewsOf(tab).find((x) => x.page === p)!;
  return v.slug ? `${tab}/${v.slug}` : tab;
}

/** Hash for a tab's default view, e.g. the header links. */
export function tabPath(tab: Tab): string {
  return pathOf(viewsOf(tab)[0].page);
}

/**
 * Address parameters that a version removed. `resolveHash` takes them out of the address (the rest of the query stays as written)
 * and returns their `note`, which the shell shows once; the page then opens as if the link never had them.
 * - `wd` (v11): "Remove the best days". The range's P90 is the better stress test.
 * - `rev=stack`, `rev=range`, `src=da` on Deal (v11): Full stack, Range across years and Day-ahead plan were revenue sources of Economics.
 */
export const REMOVED_PARAMS: { key: string; page?: RoutedPage; values?: string[]; note: string }[] = [
  {
    key: 'wd',
    note: 'This link removed the best days from the run. That option is gone, so the page shows the run without it. For a downside case, open a node report: the range shows P90, the case that 9 in 10 resampled years earned at least.',
  },
  {
    key: 'rev', page: 'deal', values: ['stack', 'range'],
    note: 'This link chose a revenue source that Deal no longer has (full stack or range across years), so the page opened with its default.',
  },
  {
    key: 'src', page: 'deal', values: ['da'],
    note: 'This link chose the day-ahead plan as the revenue source. Deal no longer has that choice, so the page opened with its default.',
  },
];

/** Take the removed parameters out of a query, keeping everything else exactly as written. */
function stripRemoved(query: string, page: RoutedPage): { query: string; notes: string[] } {
  if (!query) return { query, notes: [] };
  const notes: string[] = [];
  const kept = query.split('&').filter((pair) => {
    if (!pair) return false;
    const eq = pair.indexOf('=');
    let key = eq < 0 ? pair : pair.slice(0, eq);
    let value = eq < 0 ? '' : pair.slice(eq + 1);
    try { key = decodeURIComponent(key); value = decodeURIComponent(value); } catch { /* keep as written */ }
    const hit = REMOVED_PARAMS.find((r) => r.key === key && (!r.page || r.page === page) && (!r.values || r.values.includes(value)));
    if (!hit) return true;
    if (!notes.includes(hit.note)) notes.push(hit.note);
    return false;
  });
  return notes.length ? { query: kept.join('&'), notes } : { query, notes };
}

export interface ResolvedRoute {
  tab: Tab;
  page: RoutedPage;
  /** Query string without the "?", exactly as written. */
  query: string;
  /** The URL this route should have, `#/battery/day?...`. */
  canonical: string;
  /** One sentence for each removed parameter the address had (`REMOVED_PARAMS`); they are already out of `query` and `canonical`. */
  dropped: string[];
  /** True when the incoming hash was an old route, an unknown path or an unknown view, so the URL should be rewritten. */
  redirected: boolean;
}

/** Resolve any hash, current or from before v6, to a route. */
export function resolveHash(hash: string): ResolvedRoute {
  const raw = hash.replace(/^#\/?/, '');
  const qi = raw.indexOf('?');
  const path = qi < 0 ? raw : raw.slice(0, qi);
  let query = qi < 0 ? '' : raw.slice(qi + 1);
  const [first = '', second = ''] = path.replace(/\/+$/, '').split('/');
  let q = query;

  let dest: Dest;
  let redirected: boolean;
  const tabId = TAB_ALIAS[first] ?? first;
  if (first === 'site') {
    // The site report, `#/site?lat=&lon=&dur=&year=`. Not a view of a tab.
    dest = { page: 'site' };
    redirected = second !== '';
  } else if (first === 'watch') {
    // The watchlist, `#/watch?n=CODE,CODE&a=ID`. Opened from the header star; not a view of a tab.
    dest = { page: 'watch' };
    redirected = second !== '';
  } else if (first === 'research') {
    dest = RESEARCH_VIEWS[second] ?? RESEARCH_VIEWS[''];
    redirected = true;
  } else if ((TAB_IDS as string[]).includes(tabId)) {
    const views = viewsOf(tabId as Tab);
    const renamed = VIEW_ALIAS[tabId as Tab]?.[second];
    const hit = views.find((v) => v.slug === (renamed ?? second));
    // An unknown view opens the tab's first view.
    dest = hit ? { page: hit.page } : RETIRED_VIEWS[tabId as Tab]?.[second] ?? { page: views[0].page };
    redirected = !hit || renamed != null || tabId !== first;
  } else if ((OLD_PAGES as string[]).includes(first)) {
    dest = REPLACED[first as OldRoute]; // an old route: its content, in its new home
    redirected = true;
  } else {
    dest = { page: 'home' };
    redirected = raw !== '';
  }
  // v12: the Basis section left Market > Prices for Market > Constraints. `#/market?loc=X&b=HB_NORTH` (any address that names a second
  // location) opens Constraints with the same query, so the pair a shared link compares still opens.
  if (dest.page === 'prices' && new URLSearchParams(query).has('b')) {
    dest = { page: 'constraints' };
    redirected = true;
  }
  const stripped = stripRemoved(query, dest.page);
  query = q = stripped.query;
  if (stripped.notes.length) redirected = true;
  const params = new URLSearchParams(q);
  // V10: Data Center mode (`#/battery?mode=dc&load=100&loc=HB_WEST`, also `#/studio?mode=dc`) became Battery > Large load. The names that
  // still mean something carry over (`load` is now `lmw`; `loc`, `year` and `as` keep their names). Battery size, load factor, strategy,
  // 4CP rate, value of lost load and the rest were Data Center inputs that Large load works out itself, so they are dropped.
  if (dest.page === 'studio' && tabId === 'battery' && params.get('mode') === 'dc') {
    const mapped = new URLSearchParams();
    for (const k of ['loc', 'year']) if (params.get(k)) mapped.set(k, params.get(k)!);
    if (params.get('load')) mapped.set('lmw', params.get('load')!);
    if (params.get('as') === '1' || params.get('as') === '0') mapped.set('as', params.get('as')!);
    dest = { page: 'largeLoad' };
    q = mapped.toString();
    redirected = true;
  }
  // `#/learn?s=glossary` (before Learn had sub-pages) opens that sub-page.
  const asked = params.get('s');
  const moved = dest.page === 'learn' ? LEARN_SECTION[asked ?? ''] : undefined;
  if (moved) {
    dest = moved;
    params.delete('s');
    redirected ||= !(moved.page === 'learn' && moved.s === asked); // `#/learn?s=about` is already where it should be
  }
  // A page that took over a retired one opens at its section (`#/learn/limits` is `#/learn/method?s=limits`).
  if (dest.s) {
    params.set('s', dest.s);
    redirected ||= params.get('s') !== asked;
  }
  if (moved || dest.s) q = params.toString();
  const page = dest.page;
  return { tab: tabOf(page), page, query, dropped: stripped.notes, canonical: `#/${pathOf(page)}${q ? `?${q}` : ''}`, redirected };
}

/**
 * One value from a hash's query string (`#/learn?s=money` gives "money"), or null. Read from where the hash will be rewritten to,
 * so an old link that is still being redirected (`#/about` is `#/learn?s=about`) already answers.
 */
export function hashParam(hash: string, key: string): string | null {
  const c = resolveHash(hash).canonical;
  const qi = c.indexOf('?');
  return qi < 0 ? null : new URLSearchParams(c.slice(qi + 1)).get(key);
}

/** Hash for a page with the four selector values in the query: `#/battery?loc=HB_WEST&dur=2&year=2025&deg=10`. Links in the shell use `scenarioHash` instead. */
export function buildHash(page: Page, s: Selection) {
  const q = new URLSearchParams({ loc: s.location, dur: String(s.duration), year: String(s.year), deg: String(s.deg) });
  return `#/${pathOf(page)}?${q}`;
}
