// 4CP interval shapes and the span the sizer counts (moved here from custom/datacenter.ts when V10 Step 4 removed Data Center mode).
// The data are results/v4/fourcp/<year>.json; the rule text is custom/config/datacenter_rules.json (kept: Large load pins its numbers to it).
import rules from '../../custom/config/datacenter_rules.json';

const MIN15_MS = 900_000;

export interface FourCpInterval {
  month: number;
  label: string;
  interval_ending_local: string;
  start_utc: string;
  end_utc: string;
  resolution_minutes: number;
  ercot_4cp_mw?: number;
  hourly_load_mw?: number;
}

export interface FourCpYear {
  year: number;
  status: 'official' | 'computed';
  complete: boolean;
  intervals: FourCpInterval[];
  daily_peaks: { date: string; peak_mw: number; hour_ending: number }[];
  sources: Record<string, string>;
  notes: string[];
}

/** The UTC span counted for a 4CP interval (see datacenter_rules.json fourCp.interval). */
export function countedSpan(iv: FourCpInterval): [number, number] {
  const start = Date.parse(iv.start_utc);
  const end = Date.parse(iv.end_utc);
  if (iv.resolution_minutes === 15 && rules.fourCp.interval.coverBothConventions) return [end - MIN15_MS, end + MIN15_MS];
  return [start, end];
}
