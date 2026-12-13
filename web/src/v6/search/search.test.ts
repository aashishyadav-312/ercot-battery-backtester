import { describe, expect, it } from 'vitest';
import { buildSearchIndex, locationActions, placeActions, runSearch, suggestedPages, withLocation, type SearchData } from './search';
import type { CatalogLocation } from '../scenario/catalog';

const LOCS: CatalogLocation[] = [
  { code: 'HB_HOUSTON', kind: 'hub', years: [2024, 2025], builtIn: true },
  { code: 'HB_WEST', kind: 'hub', years: [2025], builtIn: true },
  { code: 'LZ_WEST', kind: 'zone', years: [2025], builtIn: false },
  { code: 'KEECHI_U1', kind: 'node', zone: 'LZ_SOUTH', county: 'Hays', years: [2025], builtIn: false },
  { code: 'KEECHI_U2', kind: 'node', zone: 'LZ_SOUTH', county: 'Hays', years: [2025], builtIn: false },
  { code: 'RUSSEKST_RN', kind: 'node', zone: 'LZ_NORTH', years: [2025], builtIn: false },
];
const PLACES = buildSearchIndex(
  [{ name: 'Travis', lat: 30.33, lon: -97.78 }, { name: 'Hays', lat: 30.06, lon: -98.03 }],
  [{ name: 'Austin', kind: 'city', county: 'Travis', pop: 960000, lat: 30.27, lon: -97.74 }],
);
const DATA: SearchData = { locations: LOCS, places: PLACES };
const SCENARIO = 'loc=HB_HOUSTON&mw=250&dur=4&year=2024';

describe('global search', () => {
  it('finds a node by code, with its load zone and county, and builds the Battery address first', () => {
    const [hit] = runSearch('keechi_u1', DATA, SCENARIO);
    expect([hit.group, hit.label, hit.sub]).toEqual(['Locations', 'KEECHI_U1', 'LZ_SOUTH · Hays County']);
    expect(hit.actions.map((a) => a.label)).toEqual(['Open report', 'Run a battery', 'Show on map', 'Prices']);
    expect(hit.actions[0].href.startsWith('#/nodes/report?loc=KEECHI_U1')).toBe(true);
    const studio = new URL(hit.actions[1].href.replace('#', 'http://x/#'));
    expect(studio.hash.startsWith('#/battery?')).toBe(true);
    const q = new URLSearchParams(studio.hash.slice('#/battery?'.length));
    expect([q.get('loc'), q.get('mw'), q.get('dur'), q.get('year')]).toEqual(['KEECHI_U1', '250', '4', '2024']); // the battery is kept, the place changes
    expect(hit.actions[2].href).toBe('#/nodes?loc=KEECHI_U1');
    expect(hit.actions[3].href.startsWith('#/market?loc=KEECHI_U1&mw=250')).toBe(true);
  });

  it('ignores case, spaces and underscores, and ranks exact, then prefix, then contains', () => {
    expect(runSearch('hb west', DATA).map((r) => r.label)).toEqual(['HB_WEST']);
    expect(runSearch('west', DATA).filter((r) => r.group === 'Locations').map((r) => r.label)).toEqual(['HB_WEST', 'LZ_WEST']);
    expect(runSearch('keechi', DATA).map((r) => r.label)).toEqual(['KEECHI_U1', 'KEECHI_U2']);
  });

  it('finds a county and a city with the node report as the default action', () => {
    const county = runSearch('travis', DATA).find((r) => r.label === 'Travis County')!;
    expect(county.group).toBe('Places');
    expect(county.actions.map((a) => a.label)).toEqual(['Open report', 'Show on map']);
    expect(county.actions[0].href).toBe('#/site?lat=30.3300&lon=-97.7800&place=Travis+County');
    expect(county.actions[1].href).toBe('#/nodes?lat=30.3300&lon=-97.7800');
    const city = runSearch('austin', DATA).find((r) => r.label === 'Austin')!;
    expect(city.sub).toBe('City, Travis County');
    expect(city.actions[0].href).toBe('#/site?lat=30.2700&lon=-97.7400&place=Austin');
  });

  it('reads "lat, lon" as one point, in any of the usual spellings', () => {
    for (const text of ['30.27, -97.74', '30.27 -97.74', '30.27N 97.74W', 'lat 30.27 lon -97.74']) {
      const r = runSearch(text, DATA);
      expect(r, text).toHaveLength(1);
      expect(r[0].actions[0]).toEqual({ label: 'Open report', href: '#/site?lat=30.2700&lon=-97.7400' });
      expect(r[0].actions[1].href).toBe('#/nodes?lat=30.2700&lon=-97.7400');
    }
  });

  it('says a point outside Texas is outside Texas and offers no action', () => {
    const [r] = runSearch('40.7, -74', DATA);
    expect([r.sub, r.actions]).toEqual(['Outside Texas', []]);
  });

  it('finds pages by name and goes to them', () => {
    expect(runSearch('market', DATA).filter((r) => r.group === 'Pages').map((r) => [r.label, r.actions[0].href])).toEqual([
      ['Market', '#/market'], ['Market · Track record', '#/market/track'], ['Market · Constraints', '#/market/constraints'],
    ]);
    expect(runSearch('markets', DATA)[0].actions[0].href).toBe('#/market'); // the old tab name still finds its page
    expect(runSearch('today', DATA)[0].actions[0].href).toBe('#/market'); // Today was removed: its name leads to Prices
    expect(runSearch('glossary', DATA)[0].actions[0].href).toBe('#/learn/glossary');
    expect(runSearch('findings', DATA)[0].actions[0].href).toBe('#/market/track'); // Findings was removed: its chart is on Track record
    expect(runSearch('research', DATA)[0].actions[0].href).toBe('#/market/track');
    expect(runSearch('limits', DATA)[0].actions[0].href).toBe('#/learn/method');
    expect(runSearch('about', DATA)[0].actions[0].href).toBe('#/learn');
    expect(runSearch('day', DATA).map((r) => r.actions[0].href)).toContain('#/battery/day');
  });

  it('returns nothing for an empty or unmatched query, and works without the place files', () => {
    expect(runSearch('', DATA)).toEqual([]);
    expect(runSearch('zzzzzz', DATA)).toEqual([]);
    expect(runSearch('keechi', { locations: LOCS, places: null })).toHaveLength(2);
  });

  it('suggests the first page of each tab when nothing is typed', () => {
    expect(suggestedPages().map((r) => r.actions[0].href)).toEqual(['#/home', '#/nodes', '#/fleet', '#/battery', '#/market', '#/learn']);
  });

  it('builds addresses with one function each', () => {
    expect(withLocation('', 'HB_NORTH')).toMatch(/^loc=HB_NORTH&mw=100&dur=2/);
    expect(locationActions('HB_NORTH', '')[0].href).toMatch(/^#\/nodes\/report\?loc=HB_NORTH/);
    expect(locationActions('HB_NORTH', '')[1].href).toMatch(/^#\/battery\?loc=HB_NORTH&/);
    expect(placeActions(31.5, -97.1)[0].href).toBe('#/site?lat=31.5000&lon=-97.1000');
  });
});
