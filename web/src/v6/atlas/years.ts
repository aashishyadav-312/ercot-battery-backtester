// Which all-node files the Nodes map can show. Two sources are joined:
//  - built in: `data/v4/nodes_index.json` (written by scripts/copy-data.mjs from the files in results/), and
//  - shared data: `runs/index.json` on /data/ (V7 Step 2), which adds 2022 to 2026 and 1, 2 and 4 hours. A file there wins over a built-in one
//    for the same year and duration, so a monthly refresh updates the year to date without a new build.
// Any year or duration added to either list shows up as a pill without a code change.
import { ALL_NODES_FILE } from '../../data/loader';
import { yearLabel } from '../../data/format';
import { parseNodesManifest, type NodeFileKey } from '../../v4/site/stackIndex';

export interface AtlasFile extends NodeFileKey {
  /** Read from the shared data (`runs/<file>`), not from the build. */
  live?: boolean;
  /** The year is not over: the file holds the days up to `through`. */
  partial?: boolean;
  /** Last day with prices (YYYY-MM-DD). */
  through?: string;
}

/** The files of the built-in manifest. When it is missing or empty: the one file the site always had. */
export function atlasFiles(raw: unknown): AtlasFile[] {
  const list = parseNodesManifest(raw).sort((a, b) => a.year - b.year || a.durationH - b.durationH);
  if (list.length) return list;
  const m = /^nodes_(\d{4})_(\d+(?:\.\d+)?)h\.json$/.exec(ALL_NODES_FILE);
  return m ? [{ year: Number(m[1]), durationH: Number(m[2]), file: ALL_NODES_FILE }] : [];
}

/** `runs/index.json`: `{ files: [ { year, dur, partial, through, file } ] }`. An odd entry is skipped, so a bad file lists nothing. */
export function parseRunIndex(raw: unknown): AtlasFile[] {
  const list = raw && typeof raw === 'object' && Array.isArray((raw as { files?: unknown }).files) ? (raw as { files: unknown[] }).files : [];
  return list.flatMap((e): AtlasFile[] => {
    const o = e as { year?: unknown; dur?: unknown; partial?: unknown; through?: unknown; file?: unknown } | null;
    if (!o || typeof o.year !== 'number' || typeof o.dur !== 'number' || typeof o.file !== 'string' || !/^[\w.-]+\.json$/.test(o.file)) return [];
    return [{
      year: o.year, durationH: o.dur, file: o.file, live: true,
      ...(o.partial === true ? { partial: true } : {}),
      ...(typeof o.through === 'string' ? { through: o.through } : {}),
    }];
  });
}

/** Both lists, oldest year first, then shortest duration. For one year and duration the shared file wins. */
export function mergeFiles(builtIn: AtlasFile[], live: AtlasFile[]): AtlasFile[] {
  const key = (f: AtlasFile) => `${f.year}:${f.durationH}`;
  const by = new Map(builtIn.map((f) => [key(f), f]));
  for (const f of live) by.set(key(f), f);
  return [...by.values()].sort((a, b) => a.year - b.year || a.durationH - b.durationH);
}

/** Years that have a file for this duration, ascending. */
export const yearsFor = (files: AtlasFile[], durationH: number): number[] => [...new Set(files.filter((f) => f.durationH === durationH).map((f) => f.year))].sort((a, b) => a - b);

/** Durations that have at least one file, ascending. */
export const durationsOf = (files: AtlasFile[]): number[] => [...new Set(files.map((f) => f.durationH))].sort((a, b) => a - b);

/** The file for one year and duration, if there is one. */
export const fileFor = (files: AtlasFile[], year: number, durationH: number): AtlasFile | null => files.find((f) => f.year === year && f.durationH === durationH) ?? null;

/**
 * Which file opens first: the year and duration asked for in the address when a file exists for them, else the standard 2-hour
 * duration (or the first one there is) with the latest year that has a file. That is the year to date once one is published (v7 opens on the latest year).
 */
export function pickFile(files: AtlasFile[], want: { year?: number; durationH?: number }): AtlasFile | null {
  if (!files.length) return null;
  const exact = want.year != null && want.durationH != null ? fileFor(files, want.year, want.durationH) : null;
  if (exact) return exact;
  const durs = durationsOf(files);
  const dur = want.durationH != null && durs.includes(want.durationH) ? want.durationH : durs.includes(2) ? 2 : durs[0];
  const years = yearsFor(files, dur);
  const year = want.year != null && years.includes(want.year) ? want.year : years.at(-1)!;
  return fileFor(files, year, dur);
}

/** The latest year on file is year to date. */
export const yearPill = (year: number) => yearLabel(year);
