// Returns: equity put in, debt, equity IRR and NPV for the tolled case and for merchant P90, P50 and P10, before income tax.
import { usd } from '../../data/format';
import { returnsText, type DealView, type EquityKey } from './model';
import classes from './Deal.module.css';

const ROWS: { key: EquityKey; name: string }[] = [
  { key: 'tolled', name: 'Tolled' },
  { key: 'p90', name: 'Merchant P90 (downside)' },
  { key: 'p50', name: 'Merchant P50' },
  { key: 'p10', name: 'Merchant P10 (upside)' },
];

export function ReturnsCard({ view, discountPct }: { view: DealView; discountPct: number }) {
  const e = view.result.equity;
  const irr = (x: number | null) => (x === null ? 'none' : `${(x * 100).toFixed(1)}%`);
  return (
    <section className={classes.card} aria-label="Returns" data-testid="deal-returns">
      <div className={classes.sectionHead}>
        <h2 className={classes.h2}>Returns to equity</h2>
        <p className={classes.sub}>
          What the owner's equity earns after paying the debt. Every case is discounted at the same {discountPct}%, and none has income tax. Merchant cases share one loan, set by the {view.result.bindingCase === 'p50' ? 'P50 after the haircut' : 'P90'} test.
        </p>
      </div>
      <p className={classes.sentence} data-testid="deal-returns-line">{returnsText(view)}</p>
      <div className={classes.tableWrap}>
        <table className={classes.table} data-testid="deal-returns-table">
          <thead><tr><th scope="col">Case</th><th scope="col">Debt, $/kW</th><th scope="col">Equity in, $/kW</th><th scope="col">Equity IRR</th><th scope="col">Equity NPV, $/kW</th></tr></thead>
          <tbody>
            {ROWS.map(({ key, name }) => (
              <tr key={key} data-picked={key === 'tolled' || undefined} data-testid={`deal-ret-${key}`}>
                <th scope="row">{name}</th>
                <td>{usd(e[key].debt, 0)}</td>
                <td>{usd(e[key].equity, 0)}</td>
                <td>{irr(e[key].irr)}</td>
                <td>{usd(e[key].npv, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
