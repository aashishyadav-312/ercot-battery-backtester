// Plain-language helper lines, built from result metadata and computed outputs (never typed figures).

import type { IndexRun } from './types';
import { fmtDate } from './format';

/** "2026 = Jan 1, 2026 to Mar 14, 2026, scaled to a full year. Updated monthly." for a partial year; null for a full one. */
export function yearNote(index: IndexRun[] | null, year: number): string | null {
  const rows = (index ?? []).filter((r) => r.year === year && r.annualized);
  if (!rows.length) return null;
  const start = rows.reduce((m, r) => (r.first_day < m ? r.first_day : m), rows[0].first_day);
  const end = rows.reduce((m, r) => (r.last_day > m ? r.last_day : m), rows[0].last_day);
  return `${year} = ${fmtDate(start)} to ${fmtDate(end)}, scaled to a full year. Updated monthly.`;
}

/** Which degradation costs have precomputed results. */
export function degNote(degs: readonly number[]): string {
  const list = degs.map((d) => `$${d}`);
  const costs = list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : (list[0] ?? '');
  return `Precomputed at ${costs}/MWh. Any other cost: set it in Battery.`;
}

