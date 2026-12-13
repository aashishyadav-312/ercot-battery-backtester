// Debt: three bars of debt capacity (tolled, merchant P50 after the lender haircut, merchant P90) with the merchant test that sets the merchant loan picked out,
// and a table of coverage by year for one of them.
import { useMemo } from 'react';
import { usd } from '../../data/format';
import { ChartCard } from '../../v6/ui/ChartCard';
import { debtOption } from './charts';
import { DEBT_ORDER, DEBT_SHORT, STYLE } from './config';
import { coverageNote, debtText, tailText, type DealView, type DebtKey } from './model';
import type { DealParams } from './address';
import classes from './Deal.module.css';

interface Props { set: (patch: Partial<DealParams>) => void; view: DealView; locLabel: string }

/** Revenue each year for one debt case, $/kW. */
const revenueOf = (v: DealView, k: DebtKey): number[] => (k === 'tolled' ? v.result.series.toll : k === 'p50' ? v.result.series.p50Lender : v.result.series.p90);

export function DebtCard({ set, view, locLabel }: Props) {
  const r = view.result;
  const debt = useMemo(() => ({ tolled: r.debt.tolled.debt, p50: r.debt.p50.debt, p90: r.debt.p90.debt }), [r.debt]);
  const option = useMemo(
    () => debtOption({ debt, binding: r.bindingCase, share: r.debtShare }),
    [debt, r.bindingCase, r.debtShare],
  );
  const k = view.tableCase;
  const d = r.debt[k];
  const rev = revenueOf(view, k);
  const om = view.assumptions.omPerKwYr;
  const tail = tailText(view);
  return (
    <section className={classes.card} aria-label="Debt" data-testid="deal-debt">
      <div className={classes.sectionHead}>
        <h2 className={classes.h2}>Debt</h2>
        <p className={classes.sub}>
          Debt capacity in each case at the coverage ratios in the form. Debt is the largest level payment that every year of the tenor can cover at the required coverage, paid back over the tenor.
        </p>
      </div>
      <p className={classes.sentence} data-testid="deal-debt-line">{debtText(view)}</p>
      {tail && <p className={classes.flag} data-testid="deal-tail">{tail}</p>}
      <ChartCard
        title={`Debt capacity at ${locLabel}`}
        subtitle="Debt each case could carry, in dollars per kW, and its share of the cost after the tax credit. The merchant test that sets the merchant loan is orange."
        note="Lenders set their own terms deal by deal. These are conventions from one published guide; replace them with the numbers you are given."
        option={option} height={STYLE.debtHeight}
        csv={() => DEBT_ORDER.map((c) => ({ case: DEBT_SHORT[c], debt_usd_per_kw: Math.round(debt[c] * 100) / 100, share_of_cost_after_credit: Math.round(r.debtShare[c] * 1000) / 1000, level_payment_usd_per_kw: Math.round(r.debt[c].payment * 100) / 100, binding_year: r.debt[c].bindingYear, sets_merchant_loan: c === r.bindingCase ? 1 : 0 }))}
      />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className={classes.tabs} role="group" aria-label="Case shown in the coverage table">
          <span className={classes.lab}>Coverage by year</span>
          {DEBT_ORDER.map((c) => (
            <button key={c} type="button" className={classes.pill} aria-pressed={k === c} onClick={() => set({ dk: c === r.bindingCase ? null : c })} data-testid={`deal-dk-${c}`}>{DEBT_SHORT[c]}</button>
          ))}
        </div>
        <p className={classes.note}>{coverageNote(view.terms)} Debt here is {usd(d.debt, 0)}/kW with a level payment of {usd(d.payment, 2)}/kW-yr{d.bindingYear ? `; year ${d.bindingYear} sets it` : ''}.</p>
        <div className={classes.tableWrap}>
          <table className={classes.table} data-testid="deal-dscr-table">
            <caption className="visually-hidden" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Coverage by year for {DEBT_SHORT[k]}</caption>
            <thead><tr><th scope="col">Year</th><th scope="col">Revenue</th><th scope="col">Cash for debt</th><th scope="col">Payment</th><th scope="col">Coverage</th></tr></thead>
            <tbody>
              {d.dscrByYear.map((cov, i) => (
                <tr key={i} data-picked={d.bindingYear === i + 1 || undefined}>
                  <th scope="row">{i + 1}</th>
                  <td>{usd(rev[i], 0)}</td>
                  <td>{usd(rev[i] - om, 0)}</td>
                  <td>{usd(d.payment, 2)}</td>
                  <td>{cov === null ? '–' : `${cov.toFixed(2)}x`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
