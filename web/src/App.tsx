import { Suspense, lazy, useEffect, useRef } from 'react';
import { Alert, Group, Skeleton, Text } from '@mantine/core';
import { useApp } from './state';
import { Selectors } from './components/Selectors';
import { SelectorNotes } from './components/SelectorNotes';
import { CardHeadingLevel } from './components/Card';
import { Ticker } from './components/shell/Ticker';
import { Header } from './components/shell/Header';
import { ViewBar } from './components/shell/ViewBar';
import { Footer } from './components/shell/Footer';
import { Tour } from './components/tour/Tour';
import { useScheme } from './components/shell/SchemeProvider';
import { tabsFor, type RoutedPage } from './shell/route';
import { GlobalSearch } from './v6/search/GlobalSearch';
import { DataThrough } from './v7/ui/DataThrough';
import { NearestNote } from './v7/nodes/NearestNote';
import Guide from './pages/Guide';
import { Glossary } from './pages/Learn';
import Home from './pages/Home';
import HomeV5 from './pages/HomeV5';
import { V5 } from './config/features';
const Atlas = lazy(() => import('./pages/Atlas'));
// v11 Step 3: Battery > Deal. Until Step 2 builds the Deal view it opens the old Economics page, which runs the solver pool, so it loads only when opened.
const Deal = lazy(() => import('./pages/Economics'));
const Studio = lazy(() => import('./pages/Studio')); // the solver and worker load only when someone opens this page
import Method from './pages/Method';
const SiteRedirect = lazy(() => import('./v7/nodes/SiteRedirect')); // `#/site?lat=&lon=` opens the report of the nearest node
const DayPage = lazy(() => import('./v6/day/DayPage')); // Step 5 fills it
const PricesPage = lazy(() => import('./v6/markets/PricesPage')); // Step 6 fills it
const TrendsPage = lazy(() => import('./v6/markets/TrendsPage')); // Step 6 fills it
const ReportPage = lazy(() => import('./v7/report/ReportPage')); // v7 Step 5 fills it
const FleetPage = lazy(() => import('./v8/fleet/FleetPage')); // v8 Step 3 fills it
const AssetPage = lazy(() => import('./v8/fleet/AssetPage')); // v8 Step 4 fills it
const LargeLoadPage = lazy(() => import('./v10/largeload/LargeLoadPage')); // v10 Step 3 builds it; Step 4 wires the route
const WatchPage = lazy(() => import('./v9/watch/WatchPage')); // v9 Step 2: the watchlist, opened from the header star
import classes from './App.module.css';

/** Pages that still show the top-bar scenario selectors.  */
const SELECTOR_PAGES: RoutedPage[] = []; // v6 Step 9: Economics reads the shared scenario (ScenarioBar) instead

/** Run pages whose cards sit directly under the h1. */
const FLAT_HEADINGS: RoutedPage[] = [];

/** Pages that show market data and so say how far it reaches (Learn is reference text). */
const SHOWS_DATA: RoutedPage[] = ['home', 'site', 'atlas', 'report', 'studio', 'day', 'deal', 'largeLoad', 'prices', 'trends'];

const VIEWS: Record<RoutedPage, React.ComponentType> = {
  site: SiteRedirect, watch: WatchPage, home: V5 ? HomeV5 : Home, atlas: Atlas, report: ReportPage, fleet: FleetPage, fleetAsset: AssetPage, studio: Studio, day: DayPage, deal: Deal, largeLoad: LargeLoadPage,
  prices: PricesPage, trends: TrendsPage,
  learn: Guide, method: Method, glossary: Glossary,
};

export default function App() {
  const { tab, sel, error, index, notices, dismissNotices } = useApp();
  const page = useApp().page as RoutedPage; // a route never names a retired page
  const { scheme, toggle } = useScheme();
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);

  const tabLabel = tabsFor().find((t) => t.tab === tab)!;
  const viewLabel = page === 'site' ? 'Site report' : page === 'watch' ? 'Watchlist' : tabLabel.views.find((v) => v.page === page)!.label;
  const title = page === 'site' || page === 'watch' ? viewLabel : tabLabel.views.length > 1 && page !== 'home' ? `${viewLabel} · ${tabLabel.label}` : tabLabel.label;

  useEffect(() => {
    document.title = `${title} · Chargeline`;
    // GoatCounter (privacy-friendly, cookie-free): count each page view, since hash routing never reloads the page.
    // window.goatcounter is only defined in production (see index.html), so this is a no-op in dev and previews.
    try { (window as unknown as { goatcounter?: { count: (o: object) => void } }).goatcounter?.count({ path: `/${page}`, title: document.title }); } catch { /* blocked */ }
    // After a navigation (not the first load) start at the top and move focus to the content, so keyboard
    // and screen-reader users land where a sighted visitor looks.
    if (first.current) { first.current = false; return; }
    window.scrollTo({ top: 0 });
    main.current?.focus({ preventScroll: true });
  }, [page, title]);

  const Page = VIEWS[page];
  const selectors = SELECTOR_PAGES.includes(page);
  return (
    <div className={classes.app}>
      <a className={classes.skip} href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus(); }}>Skip to content</a>
      <Ticker />
      <Header active={page === 'watch' ? null : tab} scheme={scheme} onToggleScheme={toggle} />
      <main id="main" ref={main} tabIndex={-1} className={classes.main}>
        {/* Home is the landing page: no sub-navigation above the hero. Its "Live prices" view links back to it. */}
        {page !== 'home' && page !== 'site' && page !== 'watch' && (
          <ViewBar tab={tab} page={page}>
            {selectors && <Group visibleFrom="md"><Selectors /></Group>}
            {SHOWS_DATA.includes(page) && <DataThrough />}
          </ViewBar>
        )}
        {(page === 'home' || page === 'site') && <div className={classes.through}><DataThrough /></div>}
        {page === 'report' && <NearestNote />}
        {notices.length > 0 && (
          <Alert color="yellow" variant="light" mb="md" withCloseButton onClose={dismissNotices} closeButtonLabel="Dismiss" role="status" data-testid="removed-note">
            {notices.map((n) => <Text key={n} size="sm">{n}</Text>)}
          </Alert>
        )}
        {selectors && <Group hiddenFrom="md" mb="md"><div style={{ width: '100%' }}><Selectors fullWidth /></div></Group>}
        {selectors && <SelectorNotes />}
        {/* Keyed by page so each page arrives with a short rise-and-fade (fade only under reduced motion). */}
        <div key={page} className="app-enter">
          {error ? <Text c="var(--down)">Could not load results: {error}</Text> : !index && page === 'method' ? <Skeleton h={300} radius="lg" /> : <Suspense fallback={<Skeleton h={400} radius="lg" />}><CardHeadingLevel.Provider value={FLAT_HEADINGS.includes(page) ? 2 : 3}><Page /></CardHeadingLevel.Provider></Suspense>}
        </div>
      </main>
      <Footer index={index} sel={sel} />
      <Tour />
      <GlobalSearch />
    </div>
  );
}
