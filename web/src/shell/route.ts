// Routing for the v6 shell. Pure functions only (no window access), so the redirect table is testable.
//
// Five tabs: Home, Atlas, Studio, Markets, Learn. Each page lives under one tab. Hash URLs are `#/<tab>[/<view>]?<query>`.
// Every URL from before v6 (`#/overview?loc=...`, `#/research/revenue`, `#/home/live`) resolves to its new home with the
// query kept as written, so shared links and bookmarks keep working.

import type { Selection } from '../data/types';

/** Pages that are a view of a tab (or the site report, which is not a view). */
export type RoutedPage =
  | 'site' | 'home' | 'atlas'
  | 'studio' | 'day' | 'economics'
  | 'prices' | 'trends' | 'live'
  | 'learn' | 'siteguide' | 'research' | 'method' | 'limits' | 'glossary' | 'author';
/**
 * Pages v6 retired as views. No route opens them. The ids stay so that the card components that were built for them (and the
 * copy keyed on them) still compile; a link to one lands on the page that replaced it (`LEGACY_HOME`).
 */
export type RetiredPage = 'revenue' | 'dispatch' | 'realism' | 'map';
export type Page = RoutedPage | RetiredPage;

/** Where a retired page's address now goes. Revenue, Charging pattern and Reality check became sections of Studio; Study sites folded into the Atlas. */
export const LEGACY_HOME: Record<RetiredPage, RoutedPage> = { revenue: 'studio', dispatch: 'studio', realism: 'studio', map: 'atlas' };
const routed = (p: Page): RoutedPage => (p in LEGACY_HOME ? LEGACY_HOME[p as RetiredPage] : (p as RoutedPage));

/** Routes from before the redesign. Their bare hash (`#/live`) is an old route that redirects to its new home. */
export type OldRoute = 'start' | 'guide' | 'map' | 'live' | 'overview' | 'revenue' | 'dispatch' | 'compare' | 'realism' | 'economics' | 'custom' | 'method' | 'about';
export const OLD_PAGES: OldRoute[] = ['start', 'guide', 'map', 'live', 'overview', 'revenue', 'dispatch', 'compare', 'realism', 'economics', 'custom', 'method', 'about'];

export type Tab = 'home' | 'atlas' | 'studio' | 'markets' | 'learn';

/** Where each old bare route goes. */
const REPLACED: Record<OldRoute, RoutedPage> = {
  start: 'learn', guide: 'learn', map: 'atlas', live: 'live', overview: 'studio', revenue: 'studio', dispatch: 'studio', realism: 'studio',
  compare: 'studio', custom: 'studio', economics: 'economics', method: 'method', about: 'author',
};

/**
 * The Research tab is gone. `#/research` is Learn > Findings and `#/research/method` is Learn > Method. The three run pages
 * became sections of Studio. (`economics` was the very first Economics address, under Research.)
 */
const RESEARCH_VIEWS: Record<string, RoutedPage> = {
  '': 'research', method: 'method', revenue: 'studio', charging: 'studio', dispatch: 'studio', reality: 'studio', realism: 'studio', overview: 'studio', economics: 'economics',
};

/** Views of a tab that were removed: `#/home/live` is Markets > Today, `#/studio/custom` was Studio's address in the first redesign. */
const RETIRED_VIEWS: Partial<Record<Tab, Record<string, RoutedPage>>> = {
  home: { live: 'live' },
  atlas: { sites: 'atlas', detailed: 'atlas' },
  studio: { custom: 'studio', compare: 'studio' },
  learn: { start: 'learn', research: 'research' },
};
/** Learn was one long page with sections (`#/learn?s=glossary`); the sections the sub-pages took over open them. */
const LEARN_SECTION: Record<string, RoutedPage> = { read: 'siteguide', 'left-out': 'limits', glossary: 'glossary', about: 'author' };
/** Tabs that were renamed: `#/guide/...` is `#/learn/...`. */
const TAB_ALIAS: Record<string, Tab> = { guide: 'learn' };
/** Views that were renamed: the old slug opens the new one. */
const VIEW_ALIAS: Partial<Record<Tab, Record<string, string>>> = { learn: { basics: '' } };

interface View {
  page: RoutedPage;
  slug: string;
  label: string;
}
type TabDef = { tab: Tab; label: string; views: View[] };

/** Tabs in navigation order. The first view of a tab is its default; its `slug` is empty. */
export const TABS: TabDef[] = [
  { tab: 'home', label: 'Home', views: [{ page: 'home', slug: '', label: 'Overview' }] },
  { tab: 'atlas', label: 'Atlas', views: [{ page: 'atlas', slug: '', label: 'Map' }] },
  {
    tab: 'studio', label: 'Studio',
    views: [
      { page: 'studio', slug: '', label: 'Battery' },
      { page: 'day', slug: 'day', label: 'Day' },
      { page: 'economics', slug: 'economics', label: 'Economics' },
    ],
  },
  {
    tab: 'markets', label: 'Markets',
    views: [
      { page: 'prices', slug: '', label: 'Prices' },
      { page: 'trends', slug: 'trends', label: 'Trends' },
      { page: 'live', slug: 'today', label: 'Today' },
    ],
  },
  {
    tab: 'learn', label: 'Learn',
    views: [
      { page: 'learn', slug: '', label: 'Basics' },
      { page: 'siteguide', slug: 'site-guide', label: 'Site guide' },
      { page: 'research', slug: 'findings', label: 'Findings' },
      { page: 'method', slug: 'method', label: 'Method' },
      { page: 'limits', slug: 'limits', label: 'Limits' },
      { page: 'glossary', slug: 'glossary', label: 'Glossary' },
      { page: 'author', slug: 'about', label: 'About' },
    ],
  },
];

export const tabsFor = (): TabDef[] => TABS;

export const TAB_IDS: Tab[] = TABS.map((t) => t.tab);

/** Every page that has an address. */
export const PAGES: RoutedPage[] = ['site', ...TABS.flatMap((t) => t.views.map((v) => v.page))];

export function tabOf(page: Page): Tab {
  const p = routed(page);
  if (p === 'site') return 'atlas'; // the site report is not a view of any tab, but the Atlas tab is the one that stays marked
  return TABS.find((t) => t.views.some((v) => v.page === p))!.tab;
}

export function viewsOf(tab: Tab): View[] {
  return TABS.find((t) => t.tab === tab)!.views;
}

/** Path (no leading `#/`, no query) of a page: "studio/day", "atlas". A retired page gives the path of the page that replaced it. */
export function pathOf(page: Page): string {
  const p = routed(page);
  if (p === 'site') return 'site';
  const tab = tabOf(p);
  const v = viewsOf(tab).find((x) => x.page === p)!;
  return v.slug ? `${tab}/${v.slug}` : tab;
}

/** Hash for a tab's default view, e.g. the header links. */
export function tabPath(tab: Tab): string {
  return pathOf(viewsOf(tab)[0].page);
}

export interface ResolvedRoute {
  tab: Tab;
  page: RoutedPage;
  /** Query string without the "?", exactly as written. */
  query: string;
  /** The URL this route should have, `#/studio/day?...`. */
  canonical: string;
  /** True when the incoming hash was an old route, an unknown path or an unknown view, so the URL should be rewritten. */
  redirected: boolean;
}

/** Resolve any hash, current or from before v6, to a route. */
export function resolveHash(hash: string): ResolvedRoute {
  const raw = hash.replace(/^#\/?/, '');
  const qi = raw.indexOf('?');
  const path = qi < 0 ? raw : raw.slice(0, qi);
  const query = qi < 0 ? '' : raw.slice(qi + 1);
  const [first = '', second = ''] = path.replace(/\/+$/, '').split('/');
  let q = query;

  let page: RoutedPage;
  let redirected: boolean;
  const tabId = TAB_ALIAS[first] ?? first;
  if (first === 'site') {
    // The site report, `#/site?lat=&lon=&dur=&year=`. Not a view of a tab.
    page = 'site';
    redirected = second !== '';
  } else if (first === 'research') {
    page = RESEARCH_VIEWS[second] ?? 'research';
    redirected = true;
  } else if ((TAB_IDS as string[]).includes(tabId)) {
    const views = viewsOf(tabId as Tab);
    const renamed = VIEW_ALIAS[tabId as Tab]?.[second];
    const hit = views.find((v) => v.slug === (renamed ?? second));
    // An unknown view opens the tab's first view.
    page = hit?.page ?? RETIRED_VIEWS[tabId as Tab]?.[second] ?? views[0].page;
    redirected = !hit || renamed != null || tabId !== first;
  } else if ((OLD_PAGES as string[]).includes(first)) {
    page = REPLACED[first as OldRoute]; // an old route: its content, in its new home
    redirected = true;
  } else {
    page = 'home';
    redirected = raw !== '';
  }
  // `#/learn?s=glossary` (before Learn had sub-pages) opens that sub-page.
  const params = new URLSearchParams(q);
  const moved = page === 'learn' ? LEARN_SECTION[params.get('s') ?? ''] : undefined;
  if (moved) {
    params.delete('s');
    q = params.toString();
    page = moved;
    redirected = true;
  }
  return { tab: tabOf(page), page, query, canonical: `#/${pathOf(page)}${q ? `?${q}` : ''}`, redirected };
}

/**
 * One value from a hash's query string (`#/learn/findings?f=4` gives "4"), or null. Read from where the hash will be rewritten to,
 * so an old link that is still being redirected (`#/about` is `#/learn?s=about`) already answers.
 */
export function hashParam(hash: string, key: string): string | null {
  const c = resolveHash(hash).canonical;
  const qi = c.indexOf('?');
  return qi < 0 ? null : new URLSearchParams(c.slice(qi + 1)).get(key);
}

/** Hash for a page with the four selector values in the query: `#/studio?loc=HB_WEST&dur=2&year=2025&deg=10`. Links in the shell use `scenarioHash` instead. */
export function buildHash(page: Page, s: Selection) {
  const q = new URLSearchParams({ loc: s.location, dur: String(s.duration), year: String(s.year), deg: String(s.deg) });
  return `#/${pathOf(page)}?${q}`;
}
