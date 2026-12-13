// Glossary terms added with V11 (the Deal page). Plain definitions of words a deal is argued in. The numbers they point to (haircuts,
// coverage ratios, rates) live in config/finance.json with their sources; none of them is repeated here.
import type { GlossaryTerm } from '../data/site';

export const V11_TERMS: Record<string, GlossaryTerm> = {
  toll: {
    term: 'Toll',
    definition: 'A fixed payment, in dollars per kW of power each month, that an offtaker pays the battery owner for the right to schedule the battery. The owner keeps the payment whatever the market does. The offtaker keeps what the battery earns in the market.',
  },
  dscr: {
    term: 'Debt service coverage (DSCR)',
    definition: 'Cash available to pay a lender in a year divided by what is owed that year. A lender asks for more than 1x so a weak year still pays. Contracted income is asked for less coverage than merchant income.',
  },
  lender_haircut: {
    term: 'Lender haircut',
    definition: 'The share a lender takes off merchant revenue before sizing debt on it. Debt is sized on the smaller number, so a bigger haircut means less debt.',
  },
  beat_share: {
    term: 'Beat share',
    definition: 'The share of resampled past years in which the battery’s merchant revenue was more than a year of the toll. It is a share of rearranged past years, not a probability that merchant will win.',
  },
};
