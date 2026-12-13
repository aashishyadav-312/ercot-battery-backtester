// "Where these numbers come from": every finance convention the page uses, with its source link, the date of that source, and the word
// "assumption" where the number is a pick or a placeholder rather than a published rule. Read from config/finance.json, never typed here.
import { FIN_CAVEAT, FIN_MODEL, sourcedEntries } from '../config/finance';
import classes from './Deal.module.css';

const LABEL: Record<string, string> = {
  merchantHaircut: 'Lender haircut on merchant revenue',
  'coverage.tolled': 'Coverage, tolled',
  'coverage.merchantP50': 'Coverage, merchant P50',
  'coverage.merchantP90': 'Coverage, merchant P90',
  'debt.sizedCase': 'Which case sizes the debt',
  'debt.tenorYears': 'Debt tenor',
  'debt.baseRate': 'Base rate',
  'debt.spreadBps': 'Margins over the base rate',
  'debt.gearingCheck': 'Debt as a share of cost, for comparison',
  'tax.itc': 'Investment tax credit',
  'tax.simplification': 'Tax simplification',
  'toll.termYears': 'Toll term',
  'toll.market': 'Tolls in the market',
  'toll.price': 'Starting toll',
  'returns.discountRatePct': 'Equity discount rate',
};

const links = (e: Record<string, unknown>): string[] => (Array.isArray(e.sources) ? (e.sources as string[]) : typeof e.source === 'string' ? [e.source] : []);

export function Sources() {
  const entries = sourcedEntries().filter(([path]) => LABEL[path]);
  return (
    <section className={classes.card} aria-label="Where these numbers come from" data-testid="deal-sources">
      <div className={classes.sectionHead}>
        <h2 className={classes.h2}>Where these numbers come from</h2>
        <p className={classes.sub}>{FIN_CAVEAT.text}</p>
      </div>
      <ul className={classes.srcList}>
        {entries.map(([path, e]) => (
          <li key={path} className={classes.src} data-testid={`src-${path}`}>
            <span className={classes.srcHead}>
              {LABEL[path]}
              {e.assumption === true && <span className={classes.chip}>assumption</span>}
            </span>
            <span>{String(e.text ?? '')}</span>
            <ul className={classes.srcLinks}>
              {links(e).map((u) => <li key={u}><a href={u} target="_blank" rel="noopener noreferrer">{u}</a> · as of {String(e.asOf ?? '')}</li>)}
            </ul>
          </li>
        ))}
        <li className={classes.src} data-testid="src-model">
          <span className={classes.srcHead}>How Deal models it<span className={classes.chip}>assumption</span></span>
          <span>{FIN_MODEL.text}</span>
          <ul className={classes.srcLinks}>
            <li><a href={FIN_MODEL.source} target="_blank" rel="noopener noreferrer">{FIN_MODEL.source}</a> · as of {FIN_MODEL.asOf}</li>
          </ul>
        </li>
      </ul>
    </section>
  );
}
