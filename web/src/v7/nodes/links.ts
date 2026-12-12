// Addresses of the node report (`#/nodes/report?loc=CODE&rd=2`). One function, so every path to a report is built the same way.

/** Report durations the report page offers. */
export const REPORT_DURATIONS = [1, 2, 4] as const;

export interface ReportOptions {
  /** Battery length in hours; kept only when the report has it (1, 2 or 4). */
  durationH?: number | null;
  /** "Nearest node to <place>": the place the visitor searched for, and the distance to the node in miles. The report page shows the note. */
  near?: { place: string; miles: number } | null;
}

export function reportHash(code: string, opts: ReportOptions = {}): string {
  const q = new URLSearchParams({ loc: code });
  if (opts.durationH != null && (REPORT_DURATIONS as readonly number[]).includes(opts.durationH)) q.set('rd', String(opts.durationH));
  if (opts.near) {
    q.set('np', opts.near.place);
    q.set('nd', String(Math.round(opts.near.miles * 10) / 10));
  }
  return `#/nodes/report?${q}`;
}

/** The "Nearest node to ..." note from an address query, or null. */
export function nearNote(query: string): { place: string; miles: number } | null {
  const q = new URLSearchParams(query);
  const place = q.get('np')?.trim();
  const miles = Number(q.get('nd'));
  return place && Number.isFinite(miles) && miles >= 0 ? { place: place.slice(0, 80), miles } : null;
}
