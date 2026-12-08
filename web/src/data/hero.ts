import type { IndexRun, Run, Selection } from './types';
import { num, pct } from './format';
import type { Page } from '../state';

/** A sentence split into plain text and the one figure to emphasise. */
export type Part = string | { em: string };
export interface Hero {
  parts: Part[];
  /** Plain-text version, used as a React key so the sentence cross-fades when it changes. */
  plain: string;
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const period = (r: Run) => (r.metrics.annualized ? `${r.meta.year} year-to-date` : String(r.meta.year));
const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;
const make = (parts: Part[]): Hero => ({ parts, plain: parts.map((p) => (typeof p === 'string' ? p : p.em)).join('') });

/** How concentrated the year was: the headline finding of the project. */
function concentration(r: Run): Hero | null {
  const s = r.metrics.top10_day_share;
  if (s == null) return null;
  if (s < 0.2) return make(['Revenue was spread out: the ten best days earned only ', { em: pct(s, 0) }, ` of this battery’s ${period(r)} revenue.`]);
  return make(['Ten days earned ', { em: pct(s, 0) }, ` of this battery’s ${period(r)} revenue.`]);
}

function bestMonth(r: Run): Hero | null {
  const m = r.metrics.monthly_revenue_per_kw;
  const entries = Object.entries(m).filter(([, v]) => v != null);
  const total = entries.reduce((a, [, v]) => a + v, 0);
  if (!(total > 0)) return null;
  const [k, v] = entries.reduce((a, b) => (b[1] > a[1] ? b : a));
  return make([`${MONTH_NAMES[Number(k) - 1]} was the best month, earning `, { em: pct(v / total, 0) }, ` of this battery’s ${period(r)} revenue.`]);
}

function dispatchShape(r: Run): Hero | null {
  const { values } = r.metrics.heatmap_net_mw;
  const last = Number(r.meta.last_day.slice(5, 7));
  const months = Array.from({ length: last }, (_, i) => i);
  const avg = Array.from({ length: 24 }, (_, h) => months.reduce((s, m) => s + values[m][h], 0) / months.length);
  let lo = 0;
  let hi = 0;
  avg.forEach((v, h) => {
    if (v < avg[lo]) lo = h;
    if (v > avg[hi]) hi = h;
  });
  return make(['On a typical day this battery charged hardest at ', { em: hour(lo) }, ' and discharged hardest at ', { em: hour(hi) }, '.']);
}

function capture(r: Run): Hero | null {
  const c = r.metrics.capture_rate;
  if (c == null) return null;
  if (c <= 0) return make(['Scheduled on day-ahead prices, this battery ', { em: 'lost money' }, ` in real time in ${period(r)}.`]);
  return make(['Scheduling on day-ahead prices captured ', { em: pct(c, 0) }, ` of the perfect-foresight revenue in ${period(r)}.`]);
}

/** Scenario rows of the study sites, best first. */
const mapRows = (sel: Selection, index: IndexRun[]) => index
  .filter((r) => r.year === sel.year && r.duration_h === sel.duration && r.deg_cost_per_mwh === sel.deg)
  .sort((a, b) => b.revenue_per_kw_year - a.revenue_per_kw_year);

/** Map page: how many times more the best study site earned than the weakest, for the chosen scenario. */
function mapSpread(sel: Selection, index: IndexRun[]): Hero | null {
  const rows = mapRows(sel, index);
  if (rows.length < 2) return null;
  const ratio = rows[0].revenue_per_kw_year / rows[rows.length - 1].revenue_per_kw_year;
  if (!(ratio > 0) || !Number.isFinite(ratio)) return null;
  return make(['Same battery, ', { em: `${num(ratio, 1)}×` }, ' the revenue. Location decides.']);
}

export function heroFor(page: Page, run: Run | undefined, sel: Selection, index: IndexRun[] | null): Hero | null {
  if (page === 'map') return index ? mapSpread(sel, index) : null;
  if (!run) return null;
  if (page === 'realism') return capture(run) ?? concentration(run);
  if (page === 'revenue') return bestMonth(run) ?? concentration(run);
  if (page === 'dispatch') return dispatchShape(run) ?? concentration(run);
  return concentration(run);
}
