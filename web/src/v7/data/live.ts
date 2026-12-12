// The shared data base for version 7 and later (branch `data-live`, served at /data/ on the site).
// Production builds set VITE_DATA_URL to the site's /data/ folder (deploy.yml), so every version reads one copy of the files.
// Local dev and tests fall back to public/data/live/, which scripts/copy-data.mjs fills from the .data-live worktree.
// The files are append-only (see docs/PLAN_RULES.md): a file's shape never changes once published.
import { useEffect, useState } from 'react';

const withSlash = (s: string) => (s.endsWith('/') ? s : `${s}/`);

/** Base address of the shared data, always ending in a slash. */
export const DATA_URL: string = withSlash((import.meta.env.VITE_DATA_URL as string | undefined) || `${import.meta.env.BASE_URL}data/live/`);

/** meta.json: when the data was generated and how far each data set reaches. Dates are YYYY-MM-DD. */
export interface LiveMeta {
  generated: string;
  through: { prices: string; nodeRuns?: string; queue?: string; fleet?: string };
}

/** What the last meta.json read found. Used to add `?v=` to every data address, so a refreshed file is never read from an old cache. */
let version: string | undefined;
let metaPromise: Promise<LiveMeta | undefined> | null = null;
const cache = new Map<string, Promise<unknown>>();

/** Address of a data file, with `?v=<generated>` once meta.json has been read (see loadMeta). `path` has no leading slash. */
export function liveUrl(path: string): string {
  const p = path.replace(/^\/+/, '');
  return `${DATA_URL}${p}${version ? `${p.includes('?') ? '&' : '?'}v=${encodeURIComponent(version)}` : ''}`;
}

/** Reads meta.json once. Resolves to undefined (never rejects) when the file is missing or unreadable: the site then still works with built-in data. */
export function loadMeta(): Promise<LiveMeta | undefined> {
  metaPromise ??= fetch(`${DATA_URL}meta.json`, { cache: 'no-cache' })
    .then((r) => (r.ok ? (r.json() as Promise<LiveMeta>) : undefined))
    .then((m) => {
      if (!m || typeof m !== 'object' || typeof m.generated !== 'string' || !m.through || typeof m.through !== 'object') return undefined;
      version = m.generated;
      return m;
    })
    .catch(() => undefined);
  return metaPromise;
}

/** One JSON file from the shared data, read once per path. Rejects on a missing file or an HTTP error (and forgets it, so a retry works). */
export function loadLive<T>(path: string): Promise<T> {
  let p = cache.get(path);
  if (!p) {
    p = loadMeta()
      .then(() => fetch(liveUrl(path)))
      .then((r) => {
        if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
        return r.json();
      });
    p.catch(() => cache.delete(path));
    cache.set(path, p);
  }
  return p as Promise<T>;
}

/** React hook around loadLive. Pass null to wait (nothing is fetched). */
export function useLive<T>(path: string | null): { data?: T; error?: string; loading: boolean } {
  const [state, setState] = useState<{ path: string | null; data?: T; error?: string }>({ path: null });
  useEffect(() => {
    if (path === null) return;
    let live = true;
    loadLive<T>(path).then(
      (data) => live && setState({ path, data }),
      (e: unknown) => live && setState({ path, error: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      live = false;
    };
  }, [path]);
  if (path === null) return { loading: false };
  if (state.path !== path) return { loading: true };
  return { data: state.data, error: state.error, loading: false };
}

/** meta.json for components: undefined until it is read, and when the site has no shared data. */
export function useMeta(): LiveMeta | undefined {
  const [meta, setMeta] = useState<LiveMeta | undefined>();
  useEffect(() => {
    let live = true;
    void loadMeta().then((m) => live && setMeta(m));
    return () => {
      live = false;
    };
  }, []);
  return meta;
}

/** Tests only: forget everything read so far. */
export function resetLiveForTests(): void {
  version = undefined;
  metaPromise = null;
  cache.clear();
}
