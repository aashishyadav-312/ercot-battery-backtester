// Data hooks for the report page. Each file is read once for the whole app (loadLive caches it).
import { useEffect, useMemo, useState } from 'react';
import { loadTexas } from '../../data/loader';
import type { TexasGeo } from '../../data/types';
import { outlinePath } from '../../data/home';
import { loadNodeIndex, loadPlaces } from '../../v4/geo/load';
import type { NodeIndex, Place } from '../../v4/geo/types';
import { useLive } from '../data/live';
import { REPORT_INDEX_PATH, reportPath } from './config';
import { parseReport, parseReportIndex, type ReportFile } from './model';
import { readReportParams, type ReportParams } from './params';

/** The report's address parameters, kept in step with the hash. */
export function useReportParams(): ReportParams {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return useMemo(() => readReportParams(hash), [hash]);
}

export type ReportState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; report: ReportFile }
  | { status: 'missing'; reason: string };

/** One node's report. `missing` covers a 404, a site with no shared data, and a file that is not a report. */
export function useReport(code: string | null): ReportState {
  const { data, error, loading } = useLive<unknown>(code ? reportPath(code) : null);
  return useMemo<ReportState>(() => {
    if (!code) return { status: 'idle' };
    if (loading) return { status: 'loading' };
    if (error) return { status: 'missing', reason: error };
    const report = parseReport(data);
    return report ? { status: 'ready', report } : { status: 'missing', reason: 'The file is not a node report.' };
  }, [code, data, error, loading]);
}

/** Codes that have a report; null while loading or when the index is not published. */
export function useReportIndex(enabled: boolean): string[] | null {
  const { data } = useLive<unknown>(enabled ? REPORT_INDEX_PATH : null);
  return useMemo(() => (data === undefined ? null : parseReportIndex(data)), [data]);
}

/** Lazily loaded geo files: places (city labels), the node index (where a node without a report sits) and the Texas outline. */
export function useGeo(enabled: boolean): { places: Place[] | null; nodeIndex: NodeIndex | null; outline: string | null } {
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [nodeIndex, setNodeIndex] = useState<NodeIndex | null>(null);
  const [geo, setGeo] = useState<TexasGeo | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    loadPlaces().then((p) => live && setPlaces(p)).catch(() => {});
    loadNodeIndex().then((n) => live && setNodeIndex(n)).catch(() => {});
    loadTexas().then((g) => live && setGeo(g)).catch(() => {});
    return () => { live = false; };
  }, [enabled]);
  const outline = useMemo(() => (geo ? outlinePath(geo) : null), [geo]);
  return { places, nodeIndex, outline };
}
