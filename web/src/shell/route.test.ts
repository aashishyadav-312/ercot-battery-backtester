import { describe, expect, it } from 'vitest';
import { LEGACY_HOME, OLD_PAGES, PAGES, TABS, TAB_IDS, buildHash, hashParam, navTabs, pathOf, resolveHash, tabOf, tabPath, type OldRoute } from './route';

/** Where every route from before v6 now lives. */
const OLD_TO_NEW: Record<OldRoute, string> = {
  start: '#/learn',
  guide: '#/learn',
  map: '#/nodes',
  live: '#/market',
  overview: '#/battery',
  revenue: '#/battery',
  dispatch: '#/battery',
  realism: '#/battery',
  compare: '#/battery',
  custom: '#/battery',
  economics: '#/battery/deal',
  method: '#/learn/method',
  about: '#/learn?s=about',
};

const Q = 'loc=HB_WEST&dur=4&year=2025&deg=10&mw=100&from=2025-06-01&to=2025-08-31&strat=da';

describe('the table', () => {
  it('has the five tabs in navigation order, then the Help menu (the old Learn tab)', () => {
    expect(TAB_IDS).toEqual(['home', 'nodes', 'fleet', 'battery', 'market', 'learn']);
    expect(navTabs().map((t) => t.label)).toEqual(['Home', 'Nodes', 'Fleet', 'Battery', 'Market']);
    expect(TABS.map((t) => t.label)).toEqual(['Home', 'Nodes', 'Fleet', 'Battery', 'Market', 'Help']);
    expect(TABS.filter((t) => t.help).map((t) => t.tab)).toEqual(['learn']);
    expect(TABS.map((t) => t.label)).not.toContain('Research');
  });

  it('has the views and slugs of the plan', () => {
    const table = Object.fromEntries(TABS.map((t) => [t.tab, t.views.map((v) => [v.label, v.slug])]));
    expect(table).toEqual({
      home: [['Overview', '']],
      nodes: [['Map', ''], ['Report', 'report']],
      fleet: [['Overview', ''], ['Asset', 'asset']],
      battery: [['Run', ''], ['Day', 'day'], ['Deal', 'deal'], ['Large load', 'large-load']],
      market: [['Prices', ''], ['Track record', 'track'], ['Constraints', 'constraints']],
      learn: [['Guide', ''], ['Method', 'method'], ['Glossary', 'glossary']],
    });
  });

  it('gives each view the address the plan lists', () => {
    expect(PAGES.filter((p) => p !== 'site' && p !== 'watch').map((p) => `#/${pathOf(p)}`)).toEqual([
      '#/home', '#/nodes', '#/nodes/report', '#/fleet', '#/fleet/asset', '#/battery', '#/battery/day', '#/battery/deal', '#/battery/large-load', '#/market', '#/market/track', '#/market/constraints',
      '#/learn', '#/learn/method', '#/learn/glossary',
    ]);
    expect(tabPath('market')).toBe('market');
    expect(tabPath('battery')).toBe('battery');
    expect(tabPath('nodes')).toBe('nodes');
    expect(tabPath('fleet')).toBe('fleet');
  });

  it.each(PAGES)('%s round-trips through its own path without a redirect', (page) => {
    const r = resolveHash(`#/${pathOf(page)}`);
    expect(r.page).toBe(page);
    expect(r.tab).toBe(tabOf(page));
    expect(r.redirected).toBe(false);
  });

  it('puts every page under exactly one tab', () => {
    const all = TABS.flatMap((t) => t.views.map((v) => v.page));
    expect([...all].sort()).toEqual(PAGES.filter((p) => p !== 'site' && p !== 'watch').sort());
    expect(new Set(all).size).toBe(all.length);
  });

  it('sends a retired page to the page that replaced it', () => {
    expect(LEGACY_HOME).toEqual({ revenue: 'studio', dispatch: 'studio', realism: 'studio', map: 'atlas' });
    for (const p of Object.keys(LEGACY_HOME) as (keyof typeof LEGACY_HOME)[]) {
      expect(resolveHash(`#/${pathOf(p)}`).page).toBe(LEGACY_HOME[p]);
    }
    expect(buildHash('revenue', { location: 'HB_WEST', duration: 4, year: 2025, deg: 10 })).toBe('#/battery?loc=HB_WEST&dur=4&year=2025&deg=10');
  });
});

describe('old addresses land on their new home with the query kept', () => {
  it('has a redirect for every page the app ever had', () => {
    expect(Object.keys(OLD_TO_NEW).sort()).toEqual([...OLD_PAGES].sort());
  });

  it.each(OLD_PAGES)('#/%s opens its new home and asks for the URL to be rewritten', (page) => {
    const r = resolveHash(`#/${page}`);
    expect(r.canonical).toBe(OLD_TO_NEW[page]);
    expect(r.redirected).toBe(true);
  });

  it.each(OLD_PAGES)('#/%s keeps its query string exactly as written', (page) => {
    const r = resolveHash(`#/${page}?${Q}`);
    expect(r.query).toBe(Q);
    const [path, section] = OLD_TO_NEW[page].split('?');
    expect(r.canonical).toBe(`${path}?${Q}${section ? `&${section}` : ''}`);
  });

  // One line per address the plan names. Each must keep the query.
  it.each([
    // v7 renames
    ['#/atlas', '#/nodes', 'atlas'],
    ['#/atlas/sites', '#/nodes', 'atlas'],
    ['#/atlas/detailed', '#/nodes', 'atlas'],
    ['#/studio', '#/battery', 'studio'],
    ['#/studio/day', '#/battery/day', 'day'],
    ['#/studio/economics', '#/battery/deal', 'deal'],
    ['#/battery/economics', '#/battery/deal', 'deal'],
    ['#/studio/custom', '#/battery', 'studio'],
    ['#/studio/compare', '#/battery', 'studio'],
    ['#/markets', '#/market', 'prices'],
    ['#/markets/trends', '#/market/track', 'track'],
    ['#/market/trends', '#/market/track', 'track'],
    ['#/markets/today', '#/market', 'prices'],
    ['#/home/live', '#/market', 'prices'],
    ['#/live', '#/market', 'prices'],
    // Learn: 7 views became 3
    ['#/learn/site-guide', '#/learn?s=site-guide', 'learn'],
    ['#/learn/about', '#/learn?s=about', 'learn'],
    ['#/learn/limits', '#/learn/method?s=limits', 'method'],
    ['#/learn/findings', '#/market/track', 'track'],
    ['#/learn/research', '#/market/track', 'track'],
    ['#/guide/about', '#/learn?s=about', 'learn'],
    // the Research tab (v5 and earlier)
    ['#/research', '#/market/track', 'track'],
    ['#/research/method', '#/learn/method', 'method'],
    ['#/research/revenue', '#/battery', 'studio'],
    ['#/research/charging', '#/battery', 'studio'],
    ['#/research/reality', '#/battery', 'studio'],
    ['#/research/dispatch', '#/battery', 'studio'],
    ['#/research/realism', '#/battery', 'studio'],
    ['#/research/overview', '#/battery', 'studio'],
    ['#/research/economics', '#/battery/deal', 'deal'],
    ['#/research/nonsense', '#/market/track', 'track'],
  ] as const)('%s opens %s, query kept', (old, now, page) => {
    const bare = resolveHash(old);
    expect([bare.canonical, bare.page, bare.redirected]).toEqual([now, page, true]);
    // A section (`s=`) is added after the query, which stays as written.
    const [path, section] = now.split('?');
    const r = resolveHash(`${old.split('?')[0]}?${Q}`);
    expect([r.canonical, r.page, r.redirected]).toEqual([`${path}?${Q}${section ? `&${section}` : ''}`, page, true]);
    // The new address is stable.
    expect(resolveHash(r.canonical).redirected).toBe(false);
  });

  it('never lands on a page that no longer exists', () => {
    const live = new Set<string>(PAGES);
    for (const h of ['#/market/today', '#/learn/findings', '#/learn/limits', '#/learn/site-guide', '#/learn/about', '#/research', '#/live', '#/home/live']) {
      expect(live.has(resolveHash(h).page), h).toBe(true);
    }
  });

  it('accepts the hash with or without the slash', () => {
    expect(resolveHash('#overview').canonical).toBe('#/battery');
    expect(resolveHash('overview?loc=HB_PAN').canonical).toBe('#/battery?loc=HB_PAN');
  });

  it('opens the Fleet pages, keeps the asset id, and keeps every Help address where it was', () => {
    expect(resolveHash('#/fleet')).toMatchObject({ tab: 'fleet', page: 'fleet', redirected: false });
    expect(resolveHash('#/fleet/asset?id=CBY_CBY_G1')).toMatchObject({ tab: 'fleet', page: 'fleetAsset', query: 'id=CBY_CBY_G1', canonical: '#/fleet/asset?id=CBY_CBY_G1', redirected: false });
    expect(resolveHash('#/fleet/nothing').page).toBe('fleet');
    for (const [hash, page] of [['#/learn', 'learn'], ['#/learn/method', 'method'], ['#/learn/glossary', 'glossary']] as const) {
      expect(resolveHash(hash)).toMatchObject({ page, tab: 'learn', canonical: hash, redirected: false });
    }
  });

  it('resolves the V4 and V5 Learn addresses as before', () => {
    expect(resolveHash('#/guide?loc=HB_WEST&s=ercot').canonical).toBe('#/learn?loc=HB_WEST&s=ercot');
    expect(resolveHash('#/guide/start?loc=HB_WEST').canonical).toBe('#/learn?loc=HB_WEST');
    expect(resolveHash('#/learn/start?loc=HB_WEST').canonical).toBe('#/learn?loc=HB_WEST');
    expect(resolveHash('#/learn/basics').canonical).toBe('#/learn');
    expect(hashParam('#/guide?s=ercot', 's')).toBe('ercot');
    expect(hashParam('#/about', 's')).toBe('about');
  });

  it('opens the Learn views from the old section links', () => {
    for (const [old, now, page] of [
      ['#/learn?s=read', '#/learn?loc=HB_WEST&s=site-guide', 'learn'],
      ['#/learn?s=left-out', '#/learn/method?loc=HB_WEST&s=limits', 'method'],
      ['#/learn?s=glossary', '#/learn/glossary?loc=HB_WEST', 'glossary'],
      ['#/learn?s=about', '#/learn?loc=HB_WEST&s=about', 'learn'],
      ['#/guide?s=glossary', '#/learn/glossary?loc=HB_WEST', 'glossary'],
    ] as const) {
      const r = resolveHash(`${old}&loc=HB_WEST`);
      expect([r.page, r.canonical], old).toEqual([page, now]);
    }
    expect(resolveHash('#/learn?s=money').canonical).toBe('#/learn?s=money');
    expect(resolveHash('#/learn?s=about').redirected).toBe(false);
  });
});

describe('new routes', () => {
  it('falls back to the default view of a tab for an unknown view', () => {
    expect(resolveHash('#/learn/nonsense').canonical).toBe('#/learn');
    expect(resolveHash('#/market/nonsense?loc=HB_PAN').canonical).toBe('#/market?loc=HB_PAN');
    expect(resolveHash('#/battery/nonsense').redirected).toBe(true);
    expect(resolveHash('#/nodes/nonsense').canonical).toBe('#/nodes');
  });

  it('opens Home for an empty or unknown hash', () => {
    expect(resolveHash('').page).toBe('home');
    expect(resolveHash('').redirected).toBe(false);
    expect(resolveHash('#/').tab).toBe('home');
    const r = resolveHash('#/no-such-page?loc=HB_PAN');
    expect([r.tab, r.redirected, r.canonical]).toEqual(['home', true, '#/home?loc=HB_PAN']);
  });

  it('reads the new scenario parameters without touching them', () => {
    const q = 'loc=HB_WEST&ws=70&cmp=HB_WEST:2025:2,KEECHI_U1:2025:4&date=2025-07-04&b=HB_NORTH';
    for (const path of ['battery', 'battery/day', 'market/track', 'market/constraints', 'nodes/report']) {
      const r = resolveHash(`#/${path}?${q}`);
      expect([r.redirected, r.query]).toEqual([false, q]);
    }
  });

  it('v12: an address that names a second location (b) opens Market > Constraints with the query as written', () => {
    const q = 'loc=ABC_RN&dur=2&year=2025&b=HB_NORTH';
    for (const start of ['#/market', '#/markets', '#/live', '#/home/live']) {
      const r = resolveHash(`${start}?${q}`);
      expect([r.page, r.tab, r.redirected, r.query, r.canonical]).toEqual(['constraints', 'market', true, q, `#/market/constraints?${q}`]);
    }
    // a cleared comparison (`b=`) is still the visitor's choice on that page
    expect(resolveHash('#/market?loc=HB_WEST&b=').canonical).toBe('#/market/constraints?loc=HB_WEST&b=');
    // Constraints itself is not redirected, and Prices and Track record without b stay where they are
    expect(resolveHash(`#/market/constraints?${q}`)).toMatchObject({ page: 'constraints', redirected: false });
    expect(resolveHash('#/market?loc=HB_WEST&dur=2')).toMatchObject({ page: 'prices', redirected: false });
    expect(resolveHash('#/market/track?b=HB_NORTH')).toMatchObject({ page: 'track', redirected: false });
  });

  it('takes the removed wd (best days) out of any address, keeps the rest as written, and says so once', () => {
    const r = resolveHash('#/battery?loc=HB_WEST&wd=5&ws=70&cmp=HB_WEST:2025:2');
    expect([r.page, r.redirected, r.canonical, r.query]).toEqual(['studio', true, '#/battery?loc=HB_WEST&ws=70&cmp=HB_WEST:2025:2', 'loc=HB_WEST&ws=70&cmp=HB_WEST:2025:2']);
    expect(r.dropped).toHaveLength(1);
    expect(r.dropped[0]).toContain('removed the best days');
    // every page, and an empty value too
    expect(resolveHash('#/battery/day?wd=').canonical).toBe('#/battery/day');
    expect(resolveHash('#/market?wd=3&loc=HB_WEST').canonical).toBe('#/market?loc=HB_WEST');
    // a link without it is untouched and says nothing
    expect(resolveHash('#/battery?loc=HB_WEST&ws=70')).toMatchObject({ dropped: [], redirected: false });
  });

  it('Deal drops the removed revenue sources (full stack, range across years, day-ahead plan) and names them once', () => {
    const r = resolveHash('#/battery/economics?loc=HB_WEST&dur=4&rev=stack&src=da&wd=2');
    expect([r.page, r.canonical]).toEqual(['deal', '#/battery/deal?loc=HB_WEST&dur=4']);
    expect(r.dropped).toHaveLength(3);
    expect(resolveHash('#/battery/deal?rev=range').dropped).toHaveLength(1);
    // other values of the same keys, and the same keys on other pages, are not ours to remove
    expect(resolveHash('#/battery/deal?rev=energy&src=pf')).toMatchObject({ dropped: [], canonical: '#/battery/deal?rev=energy&src=pf' });
    expect(resolveHash('#/battery?rev=stack')).toMatchObject({ dropped: [], canonical: '#/battery?rev=stack' });
  });

  it('sends Data Center mode links to Battery > Large load and maps the names that still mean something', () => {
    for (const start of ['#/battery', '#/studio']) {
      const r = resolveHash(`${start}?mode=dc&loc=HB_WEST&year=2025&load=300&as=1&mw=50&mwh=100&strat=realistic&rate=17.14`);
      expect([r.page, r.tab, r.redirected, r.canonical]).toEqual(['largeLoad', 'battery', true, '#/battery/large-load?loc=HB_WEST&year=2025&lmw=300&as=1']);
    }
    expect(resolveHash('#/battery?mode=dc').canonical).toBe('#/battery/large-load');
    expect(resolveHash('#/battery/large-load?lmw=200&fmw=50')).toMatchObject({ page: 'largeLoad', redirected: false, canonical: '#/battery/large-load?lmw=200&fmw=50' });
    // Battery without mode=dc is untouched.
    expect(resolveHash('#/battery?mode=battery&loc=HB_WEST').page).toBe('studio');
  });

  it('builds a hash with the four selector values that resolves back to the same page', () => {
    const h = buildHash('deal', { location: 'HB_WEST', duration: 4, year: 2025, deg: 10 });
    expect(h).toBe('#/battery/deal?loc=HB_WEST&dur=4&year=2025&deg=10');
    expect(resolveHash(h).page).toBe('deal');
    expect(buildHash('learn', { location: 'HB_WEST', duration: 4, year: 2025, deg: 10 })).toBe('#/learn?loc=HB_WEST&dur=4&year=2025&deg=10');
  });

  it('#/site is the site report, under the Nodes tab, with its query kept as written', () => {
    const got = resolveHash('#/site?lat=31.5&lon=-97.1&dur=2&year=2025&basis=stack');
    expect([got.page, got.tab, got.redirected, got.canonical]).toEqual(['site', 'nodes', false, '#/site?lat=31.5&lon=-97.1&dur=2&year=2025&basis=stack']);
    expect(pathOf('site')).toBe('site');
    // The watchlist is not a view of a tab either: its address keeps the codes it holds.
    const w = resolveHash('#/watch?n=A_RN,B_RN&a=X1');
    expect([w.page, w.redirected, w.canonical, w.query]).toEqual(['watch', false, '#/watch?n=A_RN,B_RN&a=X1', 'n=A_RN,B_RN&a=X1']);
    expect(pathOf('watch')).toBe('watch');
    expect(resolveHash('#/watch/extra').redirected).toBe(true);
    expect(resolveHash('#/site').page).toBe('site');
  });

  it('the old Atlas address with a site opens the Nodes map, query kept', () => {
    expect(resolveHash('#/nodes?lat=31&lon=-97&dur=2&year=2025').canonical).toBe('#/nodes?lat=31&lon=-97&dur=2&year=2025');
    expect(resolveHash('#/nodes?lat=31&lon=-97&dur=2&year=2025').redirected).toBe(false);
    expect(resolveHash('#/nodes/report?loc=COYOTE_ESS1&rd=2&rs=10').canonical).toBe('#/nodes/report?loc=COYOTE_ESS1&rd=2&rs=10');
  });
});
