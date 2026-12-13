import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// docs/REDESIGN.md, ground rule 2: no hardcoded result numbers in JSX. This is the grep from that rule
// (grep -rnE '\$?[0-9]+\.[0-9]' web/src/pages web/src/components), applied as a test to every file the redesign has
// rebuilt so far. Older pages still have hits (chart styling, copy); add each page here as its step rebuilds it.
// Geometry and formula constants live in src/data/*.ts, next to the data they shape, where they are tested.
const REBUILT = [
  'pages/Home.tsx',
  'pages/HomeV5.tsx',
  'v5/siteTarget.ts',
  'v5/site/report.ts',
  'v5/method/V5Method.tsx',
  'v5/glossary.ts',
  'components/home/HomeMap.tsx',
  'pages/Atlas.tsx',
  'components/atlas/AtlasMap.tsx',
  'pages/Studio.tsx',
  'components/live/MoveArrow.tsx',
  'v4/method/V4Method.tsx',
  'v4/learn/Screening.tsx',
  'v6/sizing/BestLength.tsx',
  'v7/home/TopNodes.tsx',
  'v7/nodes/SiteRedirect.tsx',
  'v7/nodes/NearestNote.tsx',
  'v7/range/RangeCard.tsx',
  'v7/range/DotPlot.tsx',
];

// v6 (Step 11): every screen file under src/v6 is checked as well, so a new v6 screen is covered without being listed here. The few
// files below have decimals that are styling only (line heights, stroke widths, an input step, an example coordinate in a hint).
const V6_STYLE_ONLY = new Set([
  'v6/ui/ChartCard.tsx', 'v6/search/GlobalSearch.tsx', 'v6/search/SearchButton.tsx', 'v6/scenario/ScenarioBar.tsx',
  'v13/track/PastYears.tsx', 'v6/markets/PricesPage.tsx', 'v6/contact/BookCall.tsx',
]);
const V6_SCREENS = (readdirSync(new URL('../v6', import.meta.url), { recursive: true }) as string[])
  .map((f) => `v6/${f.split('\\').join('/')}`)
  .filter((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx') && !V6_STYLE_ONLY.has(f) && !REBUILT.includes(f))
  .sort();

// v7 (Step 5): every screen file of the node report is checked too.
const V7_REPORT = (readdirSync(new URL('../v7/report', import.meta.url)) as string[])
  .filter((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx'))
  .map((f) => `v7/report/${f}`)
  .sort();

// v8 (Step 3): every screen file of the Fleet overview is checked too (the asset page is Step 4's and is added by it).
const V8_FLEET = (readdirSync(new URL('../v8/fleet', import.meta.url)) as string[])
  .filter((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx') && !f.startsWith('Asset'))
  .map((f) => `v8/fleet/${f}`)
  .sort();

// v9 (Step 3): the Monday email sign-up.
const V9_BRIEF = (readdirSync(new URL('../v9/brief', import.meta.url)) as string[])
  .filter((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx'))
  .map((f) => `v9/brief/${f}`)
  .sort();

// v10 (Step 3): every screen file of the Large load page.
const V10_LARGELOAD = (readdirSync(new URL('../v10/largeload', import.meta.url)) as string[])
  .filter((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx'))
  .map((f) => `v10/largeload/${f}`)
  .sort();

// v11 (Step 2): every screen file of the Deal page.
const V11_DEAL = (readdirSync(new URL('../v11/deal', import.meta.url)) as string[])
  .filter((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx'))
  .map((f) => `v11/deal/${f}`)
  .sort();

// v12 (Step 4): every screen file of the Constraints view and the report section.
const V12_CONSTRAINTS = (readdirSync(new URL('../v12/constraints', import.meta.url)) as string[])
  .filter((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx') && f !== 'ConstraintsPage.tsx')
  .map((f) => `v12/constraints/${f}`)
  .sort();

// v13 (Step 2): every screen file of Market > Track record. PastYears.tsx stays in V6_STYLE_ONLY (it is the moved Trends chart, with its own
// styling decimals), so it is skipped here; every new screen (page, next month, hit tiles, past months) must have none.
const V13_TRACK = (readdirSync(new URL('../v13/track', import.meta.url)) as string[])
  .filter((f) => f.endsWith('.tsx') && !f.endsWith('.test.tsx') && f !== 'PastYears.tsx')
  .map((f) => `v13/track/${f}`)
  .sort();

describe('no hardcoded decimal numbers in rebuilt screens', () => {
  it('checks the v13 track record screens too', () => expect(V13_TRACK.length).toBeGreaterThan(3));
  it('checks the v12 constraints screens too', () => expect(V12_CONSTRAINTS.length).toBeGreaterThan(5));
  it('checks the v11 deal screens too', () => expect(V11_DEAL.length).toBeGreaterThan(5));
  it('checks the v10 large load screens too', () => expect(V10_LARGELOAD.length).toBeGreaterThan(4));
  it('checks the v9 sign-up box too', () => expect(V9_BRIEF.length).toBeGreaterThan(0));
  it('checks the v8 fleet screens too', () => expect(V8_FLEET.length).toBeGreaterThan(3));
  it('checks the v7 report screens too', () => expect(V7_REPORT.length).toBeGreaterThan(2));
  it('checks the v6 screens too', () => expect(V6_SCREENS.length).toBeGreaterThan(10));
  it.each([...REBUILT, ...V6_SCREENS, ...V7_REPORT, ...V8_FLEET, ...V9_BRIEF, ...V10_LARGELOAD, ...V11_DEAL, ...V12_CONSTRAINTS, 'v12/constraints/ConstraintsPage.tsx', ...V13_TRACK])('%s', (file) => {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    const hits = src.split('\n').map((line, i) => ({ line: i + 1, text: line.trim() })).filter((l) => /\$?[0-9]+\.[0-9]/.test(l.text));
    expect(hits).toEqual([]);
  });
});
