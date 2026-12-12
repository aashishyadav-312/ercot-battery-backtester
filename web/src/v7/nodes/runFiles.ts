// Reads the all-node files for the Nodes map, Home and the screener: the built-in ones (results/nodes_*.json) and the ones on /data/
// (`runs/`, published by V7 Step 2). Every read is cached by the loaders underneath, so each file is fetched once per visit.
import { loadNodesFile, loadNodesManifest } from '../../data/loader';
import type { NodesFile } from '../../data/types';
import { atlasFiles, mergeFiles, parseRunIndex, type AtlasFile } from '../../v6/atlas/years';
import { loadLive } from '../data/live';

/** The shared-data index. Never rejects: a site with no `runs/` still shows the built-in files. */
export const loadRunIndex = (): Promise<AtlasFile[]> => loadLive<unknown>('runs/index.json').then(parseRunIndex, () => []);

/** Built-in and shared files, joined (see mergeFiles). */
export async function loadAtlasFiles(): Promise<AtlasFile[]> {
  const [raw, live] = await Promise.all([loadNodesManifest().catch(() => null), loadRunIndex()]);
  return mergeFiles(atlasFiles(raw), live);
}

/** One all-node file, from wherever the list says it is. */
export const loadAtlasFile = (f: AtlasFile): Promise<NodesFile> => (f.live ? loadLive<NodesFile>(`runs/${f.file}`) : loadNodesFile(f.file));

/** The file Home reads: the latest year at the standard duration (2 hours when there is one). Null when there is no file at all. */
export function homeFile(files: AtlasFile[]): AtlasFile | null {
  const two = files.filter((f) => f.durationH === 2);
  const pool = two.length ? two : files;
  return pool.reduce<AtlasFile | null>((best, f) => (!best || f.year > best.year ? f : best), null);
}
