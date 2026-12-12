// The one-sentence verdict (docs/PLAN_V7.md, "Verdict"): tier by percentile for the chosen length, whether the tier held in every year,
// and what is being built nearby. Every number comes from the report and batteries files.
import { num } from '../../data/format';
import { allPctYears, joinList, tierOf, yearTag, type ReportFile } from './model';
import { BOTTOM_TIER, TIERS, type Dur, type TierLabel } from './config';
import type { Nearby } from '../assets/nearby';

export interface Verdict {
  /** "Top 10% of ERCOT nodes for 2-hour batteries in each of 2024, 2025 and 2026 YTD." */
  headline: string;
  /** "412 MW operating and 1,530 MW planned or in the queue within 50 miles." Null when the batteries file is not available. */
  nearby: string | null;
  tier: TierLabel;
  /** Years the tier held in (at least as good as the latest year's tier). */
  held: number[];
  years: number[];
}

/** True when a percentile is at least as good as the tier (Bottom half: only another bottom-half year). */
function holds(tier: TierLabel, pct: number): boolean {
  if (tier === BOTTOM_TIER) return tierOf(pct) === BOTTOM_TIER;
  const min = TIERS.find((t) => t.label === tier)!.min;
  return pct >= min;
}

const mw = (v: number): string => `${num(Math.round(v))} MW`;

/** The sentence about neighbours. Planned and queue MW are summed; the part with a signed interconnection agreement is said separately. */
export function nearbySentence(n: Nearby, miles: number): string {
  const ahead = n.planned.mw + n.queue.mw;
  const signed = n.planned.signed.mw + n.queue.signed.mw;
  if (n.operating.mw === 0 && ahead === 0) return `No batteries operating, planned or in the queue within ${miles} miles.`;
  const first = `${mw(n.operating.mw)} operating and ${mw(ahead)} planned or in the queue within ${miles} miles.`;
  return ahead > 0 ? `${first} ${mw(signed)} of that has a signed interconnection agreement.` : first;
}

/** Null when the report has no percentile for this length (a hub or zone). */
export function buildVerdict(r: ReportFile, dur: Dur, nearby: Nearby | null, miles: number): Verdict | null {
  const byYear = r.pct[String(dur)];
  const years = allPctYears(r).filter((y) => byYear && Number.isFinite(byYear[String(y)]));
  if (!byYear || !years.length) return null;
  const latest = byYear[String(years[years.length - 1])];
  const tier = tierOf(latest);
  const held = years.filter((y) => holds(tier, byYear[String(y)]));
  const tag = (y: number) => yearTag(y, r.through);
  const every = `in ${years.length === 2 ? 'both' : 'each of'} ${joinList(years.map(tag))}`;
  // When the latest tier did not hold every year, lead with the best tier that did (a node in the top quarter every year and the
  // top tenth this year reads "Top 25% ... in each of ..., and Top 10% in 2026 YTD", not "Top 10% ... in 1 of 4 years").
  const steady = held.length < years.length ? TIERS.find((t) => t.min < (TIERS.find((x) => x.label === tier)?.min ?? -1) && years.every((y) => holds(t.label, byYear[String(y)]))) : undefined;
  const headline = years.length === 1
    ? `${tier} of ERCOT nodes for ${dur}-hour batteries in ${tag(years[0])}.`
    : held.length === years.length
      ? `${tier} of ERCOT nodes for ${dur}-hour batteries ${every}.`
      : steady
        ? `${steady.label} of ERCOT nodes for ${dur}-hour batteries ${every}, and ${tier} in ${joinList(held.map(tag))}.`
        : `${tier} of ERCOT nodes for ${dur}-hour batteries in ${held.length} of ${years.length} years (${joinList(held.map(tag))}).`;
  return {
    headline,
    nearby: nearby ? nearbySentence(nearby, miles) : null,
    tier, held, years,
  };
}
