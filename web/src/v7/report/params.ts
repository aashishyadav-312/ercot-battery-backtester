// The report's address: `#/nodes/report?loc=CODE&rd=2&rs=0`. Pure, so the round trip is testable.
import { DEFAULT_DUR, DURATIONS, SPREAD_CUTS, type Dur } from './config';

export interface ReportParams {
  /** The node, hub or zone; null when the address names none. */
  loc: string | null;
  /** Battery length in hours. */
  rd: Dur;
  /** "More batteries nearby" spread cut in percent (read by the range card). */
  rs: (typeof SPREAD_CUTS)[number];
}

const query = (hash: string): URLSearchParams => new URLSearchParams(hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '');

/** Reads `loc`, `rd` and `rs` from a hash. An odd or missing value falls back to the default (no location, 2 hours, no cut). */
export function readReportParams(hash: string): ReportParams {
  const q = query(hash);
  const rd = Number(q.get('rd'));
  const rs = Number(q.get('rs'));
  return {
    loc: q.get('loc')?.trim() || null,
    rd: (DURATIONS as readonly number[]).includes(rd) ? (rd as Dur) : DEFAULT_DUR,
    rs: (SPREAD_CUTS as readonly number[]).includes(rs) ? (rs as ReportParams['rs']) : 0,
  };
}

/** The hash for a report. `rs` is written only when it is not 0, so a plain link stays short. */
export function reportHash(p: { loc: string; rd?: Dur; rs?: number }): string {
  const q = new URLSearchParams({ loc: p.loc, rd: String(p.rd ?? DEFAULT_DUR) });
  if (p.rs) q.set('rs', String(p.rs));
  return `#/nodes/report?${q}`;
}
