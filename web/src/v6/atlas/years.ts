// Which all-node files the Atlas can show. The list is `data/v4/nodes_index.json` (written by scripts/copy-data.mjs from the
// files in results/): any year or duration added there later shows up as a pill without a code change.
import { ALL_NODES_FILE } from '../../data/loader';
import { yearLabel } from '../../data/format';
import { parseNodesManifest, type NodeFileKey } from '../../v4/site/stackIndex';

export type AtlasFile = NodeFileKey;

/** The files of the manifest, oldest year first, then shortest duration. When the manifest is missing or empty: the one file the site always had. */
export function atlasFiles(raw: unknown): AtlasFile[] {
  const list = parseNodesManifest(raw).sort((a, b) => a.year - b.year || a.durationH - b.durationH);
  if (list.length) return list;
  const m = /^nodes_(\d{4})_(\d+(?:\.\d+)?)h\.json$/.exec(ALL_NODES_FILE);
  return m ? [{ year: Number(m[1]), durationH: Number(m[2]), file: ALL_NODES_FILE }] : [];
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
