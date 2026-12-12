// v7 Step 3 removed Markets > Today, Findings, the 10-location Site guide page and Learn's separate views. No source file may still link to
// their old addresses, name their pages or keep their search entries. The redirect table (route.ts) is the one place the old names live.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TABS } from './route';

const SRC = join(process.cwd(), 'src');
const files: string[] = [];
(function walk(dir: string) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(f) && !/\.test\./.test(f)) files.push(p);
  }
})(SRC);

const ALLOWED = new Set(['shell/route.ts']);
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('removed pages leave nothing behind', () => {
  const OLD_ADDRESSES = [/#\/markets\b/, /#\/atlas\b/, /#\/studio\b/, /#\/research\b/, /#\/live\b/, /#\/home\/live/, /(?<!images\/)site-guide(?!['"`])/];
  it.each(OLD_ADDRESSES.map((re) => [String(re), re] as const))('no source links to %s', (_n, re) => {
    const hits = files.filter((f) => !ALLOWED.has(relative(SRC, f).replace(/\\/g, '/'))).filter((f) => re.test(code(readFileSync(f, 'utf8'))));
    expect(hits.map((f) => relative(SRC, f))).toEqual([]);
  });

  it('the page files are gone', () => {
    const names = files.map((f) => relative(SRC, f).replace(/\\/g, '/'));
    for (const gone of ['pages/Live.tsx', 'pages/Research.tsx', 'components/home/LiveChip.tsx', 'components/live/HubTiles.tsx', 'live/chip.ts']) expect(names, gone).not.toContain(gone);
  });

  it('no tab has a Today, Findings, Limits, About or Site guide view', () => {
    const labels = TABS.flatMap((t) => t.views.map((v) => v.label));
    for (const gone of ['Today', 'Findings', 'Limits', 'About', 'Site guide', 'Basics']) expect(labels).not.toContain(gone);
  });
});
