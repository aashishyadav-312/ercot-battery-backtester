// Glossary terms added with V7 (the node report). Plain definitions, no market rule values, so no source line.
// The P90 / P50 / P10 wording follows docs/PLAN_RULES.md ("P-value convention"): P90 is the downside case.
import type { V5Term } from '../v5/glossary';

export const V7_TERMS: Record<string, V5Term> = {
  premium_over_hub: {
    term: 'Premium over hub',
    definition: 'What a battery at a node earned in a month, minus what the same battery earned at that node’s hub, in dollars per kW. Positive means the node beat the hub. Hubs have no premium. It is computed from past prices.',
  },
  percentile: {
    term: 'Percentile (rank)',
    definition: 'Where a node stands among all ERCOT resource nodes for the same year and battery length: the share of nodes that earned the same or less. "Top 10%" means 90% or more of nodes earned the same or less. A partial year compares every node over the same dates.',
  },
  p_values: {
    term: 'P90, P50, P10',
    definition: 'Three points of a range of yearly revenue. P90 is the downside case: 90% of the resampled years earned at least this much. P50 is the middle (the median). P10 is the upside case: only 10% of the resampled years earned more. They describe past prices rearranged, not a forecast.',
  },
  month_block_resampling: {
    term: 'Month-block resampling',
    definition: 'How the range is made. For each calendar month, one past year’s result for that month is drawn at random, and the twelve draws are added up to one synthetic year. This repeats 10,000 times. Months stay whole so that a hot July stays a hot July. Only complete months are used, and a node with too little history gets no range.',
  },
  queue: {
    term: 'Interconnection queue',
    definition: 'The list of projects that have asked ERCOT to connect to the grid and have not yet been built. Queue projects may never be built. One with no coordinates is placed at the centre of its county, and the page says so.',
  },
};
