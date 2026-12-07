import { describe, expect, it } from 'vitest';
import { LEGACY_HOME, OLD_PAGES, PAGES, TABS, TAB_IDS, buildHash, hashParam, pathOf, resolveHash, tabOf, tabPath, type OldRoute } from './route';

/** Where every route from before v6 now lives (plan: Shared contracts, Routes). */
const OLD_TO_NEW: Record<OldRoute, string> = {
  start: '#/learn',
  guide: '#/learn',
  map: '#/atlas',
  live: '#/markets/today',
  overview: '#/studio',
  revenue: '#/studio',
  dispatch: '#/studio',
  realism: '#/studio',
  compare: '#/studio',
  custom: '#/studio',
  economics: '#/studio/economics',
  method: '#/learn/method',
  about: '#/learn/about',
};

const Q = 'loc=HB_WEST&dur=4&year=2025&deg=10&mw=100&from=2025-06-01&to=2025-08-31&strat=da';

describe('the table', () => {
  it('has the five tabs in navigation order', () => {
    expect(TAB_IDS).toEqual(['home', 'atlas', 'studio', 'markets', 'learn']);
    expect(TABS.map((t) => t.label)).toEqual(['Home', 'Atlas', 'Studio', 'Markets', 'Learn']);
    expect(TABS.map((t) => t.label)).not.toContain('Research');
  });

  it('has the views and slugs of the plan', () => {
    const table = Object.fromEntries(TABS.map((t) => [t.tab, t.views.map((v) => [v.label, v.slug])]));
    expect(table).toEqual({
      home: [['Overview', '']],
      atlas: [['Map', '']],
      studio: [['Battery', ''], ['Day', 'day'], ['Economics', 'economics']],
      markets: [['Prices', ''], ['Trends', 'trends'], ['Today', 'today']],
      learn: [['Basics', ''], ['Site guide', 'site-guide'], ['Findings', 'findings'], ['Method', 'method'], ['Limits', 'limits'], ['Glossary', 'glossary'], ['About', 'about']],
    });
  });

  it('gives each view the address the plan lists', () => {
    expect(PAGES.filter((p) => p !== 'site').map((p) => `#/${pathOf(p)}`)).toEqual([
      '#/home', '#/atlas', '#/studio', '#/studio/day', '#/studio/economics', '#/markets', '#/markets/trends', '#/markets/today',
      '#/learn', '#/learn/site-guide', '#/learn/findings', '#/learn/method', '#/learn/limits', '#/learn/glossary', '#/learn/about',
    ]);
    expect(tabPath('markets')).toBe('markets');
    expect(tabPath('studio')).toBe('studio');
  });

  it.each(PAGES)('%s round-trips through its own path without a redirect', (page) => {
    const r = resolveHash(`#/${pathOf(page)}`);
    expect(r.page).toBe(page);
    expect(r.tab).toBe(tabOf(page));
    expect(r.redirected).toBe(false);
  });

  it('puts every page under exactly one tab', () => {
    const all = TABS.flatMap((t) => t.views.map((v) => v.page));
    expect([...all].sort()).toEqual(PAGES.filter((p) => p !== 'site').sort());
    expect(new Set(all).size).toBe(all.length);
  });

  it('sends a retired page to the page that replaced it', () => {
    expect(LEGACY_HOME).toEqual({ revenue: 'studio', dispatch: 'studio', realism: 'studio', map: 'atlas' });
    for (const p of Object.keys(LEGACY_HOME) as (keyof typeof LEGACY_HOME)[]) {
      expect(resolveHash(`#/${pathOf(p)}`).page).toBe(LEGACY_HOME[p]);
    }
    expect(buildHash('revenue', { location: 'HB_WEST', duration: 4, year: 2025, deg: 10 })).toBe('#/studio?loc=HB_WEST&dur=4&year=2025&deg=10');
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
    expect(r.canonical).toBe(`${OLD_TO_NEW[page]}?${Q}`);
  });

  // One line per address the plan names. Each must keep the query.
  it.each([
    ['#/research', '#/learn/findings', 'research'],
    ['#/research/method', '#/learn/method', 'method'],
    ['#/research/revenue', '#/studio', 'studio'],
    ['#/research/charging', '#/studio', 'studio'],
    ['#/research/reality', '#/studio', 'studio'],
    ['#/research/dispatch', '#/studio', 'studio'],
    ['#/research/realism', '#/studio', 'studio'],
    ['#/research/overview', '#/studio', 'studio'],
    ['#/research/economics', '#/studio/economics', 'economics'],
    ['#/research/nonsense', '#/learn/findings', 'research'],
    ['#/home/live', '#/markets/today', 'live'],
    ['#/live', '#/markets/today', 'live'],
    ['#/atlas/sites', '#/atlas', 'atlas'],
    ['#/atlas/detailed', '#/atlas', 'atlas'],
    ['#/studio/custom', '#/studio', 'studio'],
    ['#/studio/compare', '#/studio', 'studio'],
    ['#/learn/research', '#/learn/findings', 'research'],
  ] as const)('%s opens %s, query kept', (old, now, page) => {
    const bare = resolveHash(old);
    expect([bare.canonical, bare.page, bare.redirected]).toEqual([now, page, true]);
    const r = resolveHash(`${old}?${Q}`);
    expect([r.canonical, r.page, r.redirected]).toEqual([`${now}?${Q}`, page, true]);
    // The new address is stable.
    expect(resolveHash(`${now}?${Q}`).redirected).toBe(false);
  });

  it('keeps the finding number of a Research link', () => {
    expect(resolveHash('#/research?f=4').canonical).toBe('#/learn/findings?f=4');
    expect(hashParam('#/research?f=4', 'f')).toBe('4');
    expect(hashParam('#/learn/findings?loc=HB_WEST&f=11', 'f')).toBe('11');
    expect(hashParam('#/learn/findings', 'f')).toBeNull();
  });

  it('accepts the hash with or without the slash', () => {
    expect(resolveHash('#overview').canonical).toBe('#/studio');
    expect(resolveHash('overview?loc=HB_PAN').canonical).toBe('#/studio?loc=HB_PAN');
  });

  it('resolves the V4 and V5 Learn addresses as before', () => {
    expect(resolveHash('#/guide?loc=HB_WEST&s=ercot').canonical).toBe('#/learn?loc=HB_WEST&s=ercot');
    expect(resolveHash('#/guide/start?loc=HB_WEST').canonical).toBe('#/learn?loc=HB_WEST');
    expect(resolveHash('#/learn/start?loc=HB_WEST').canonical).toBe('#/learn?loc=HB_WEST');
    expect(resolveHash('#/learn/basics').canonical).toBe('#/learn');
    expect(hashParam('#/guide?s=ercot', 's')).toBe('ercot');
    expect(hashParam('#/about', 's')).toBeNull();
  });

  it('opens the Learn sub-pages from the old section links', () => {
    for (const [old, now, page] of [
      ['#/learn?s=read', '#/learn/site-guide', 'siteguide'],
      ['#/learn?s=left-out', '#/learn/limits', 'limits'],
      ['#/learn?s=glossary', '#/learn/glossary', 'glossary'],
      ['#/learn?s=about', '#/learn/about', 'author'],
      ['#/guide?s=glossary', '#/learn/glossary', 'glossary'],
      ['#/guide/about', '#/learn/about', 'author'],
    ] as const) {
      const joiner = old.includes('?') ? '&' : '?';
      const r = resolveHash(`${old}${joiner}loc=HB_WEST`);
      expect([r.page, r.redirected, r.canonical], old).toEqual([page, true, `${now}?loc=HB_WEST`]);
    }
    expect(resolveHash('#/learn?s=money').canonical).toBe('#/learn?s=money');
  });
});

describe('new routes', () => {
  it('falls back to the default view of a tab for an unknown view', () => {
    expect(resolveHash('#/learn/nonsense').canonical).toBe('#/learn');
    expect(resolveHash('#/markets/nonsense?loc=HB_PAN').canonical).toBe('#/markets?loc=HB_PAN');
    expect(resolveHash('#/studio/nonsense').redirected).toBe(true);
  });

  it('opens Home for an empty or unknown hash', () => {
    expect(resolveHash('').page).toBe('home');
    expect(resolveHash('').redirected).toBe(false);
    expect(resolveHash('#/').tab).toBe('home');
    const r = resolveHash('#/no-such-page?loc=HB_PAN');
    expect([r.tab, r.redirected, r.canonical]).toEqual(['home', true, '#/home?loc=HB_PAN']);
  });

  it('reads the new scenario parameters without touching them', () => {
    const q = 'loc=HB_WEST&ws=70&wd=5&cmp=HB_WEST:2025:2,KEECHI_U1:2025:4&date=2025-07-04&b=HB_NORTH';
    for (const path of ['studio', 'studio/day', 'markets', 'markets/trends']) {
      const r = resolveHash(`#/${path}?${q}`);
      expect([r.redirected, r.query]).toEqual([false, q]);
    }
  });

  it('keeps Data Center mode inside Studio', () => {
    const r = resolveHash('#/studio?mode=dc&loc=HB_WEST');
    expect([r.page, r.redirected, r.canonical]).toEqual(['studio', false, '#/studio?mode=dc&loc=HB_WEST']);
  });

  it('builds a hash with the four selector values that resolves back to the same page', () => {
    const h = buildHash('economics', { location: 'HB_WEST', duration: 4, year: 2025, deg: 10 });
    expect(h).toBe('#/studio/economics?loc=HB_WEST&dur=4&year=2025&deg=10');
    expect(resolveHash(h).page).toBe('economics');
    expect(buildHash('learn', { location: 'HB_WEST', duration: 4, year: 2025, deg: 10 })).toBe('#/learn?loc=HB_WEST&dur=4&year=2025&deg=10');
  });

  it('#/site is the site report, under the Atlas tab, with its query kept as written', () => {
    const got = resolveHash('#/site?lat=31.5&lon=-97.1&dur=2&year=2025&basis=stack');
    expect([got.page, got.tab, got.redirected, got.canonical]).toEqual(['site', 'atlas', false, '#/site?lat=31.5&lon=-97.1&dur=2&year=2025&basis=stack']);
    expect(pathOf('site')).toBe('site');
    expect(resolveHash('#/site').page).toBe('site');
  });

  it('the Atlas address with a site still opens the Atlas', () => {
    expect(resolveHash('#/atlas?lat=31&lon=-97&dur=2&year=2025').canonical).toBe('#/atlas?lat=31&lon=-97&dur=2&year=2025');
  });
});
