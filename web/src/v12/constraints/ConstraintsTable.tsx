// Constraints ranked by binding hours in the month on screen. A row chooses the constraint the map, chart and project list show.
import { useState } from 'react';
import { num, usd } from '../../data/format';
import { TABLE_ROWS } from './config';
import { lineOrInterface, monthIndex, type Constraint } from './model';
import { Sparkline } from './Sparkline';
import classes from './Constraints.module.css';

interface Props {
  /** The constraints that bound this month, most hours first. */
  rows: readonly Constraint[];
  /** The chosen constraint, drawn at the bottom even when it did not bind this month. */
  chosen: Constraint;
  month: string;
  year: number;
  selected: string;
  onSelect: (id: string) => void;
  /** Index 0..11 of the last month with data. */
  last: number;
}

export function ConstraintsTable({ rows, chosen, month, year, selected, onSelect, last }: Props) {
  const [all, setAll] = useState(false);
  const mi = monthIndex(month);
  // The chosen constraint is always on screen, even when it did not bind this month and sits below the cut.
  const top = rows.slice(0, TABLE_ROWS);
  const base = all ? rows : top;
  const shown = base.some((c) => c.id === chosen.id) ? base : [...base, chosen];
  const peak = Math.max(...rows.map((c) => c.hours[mi]), 1);
  const none = !rows.length;
  return (
    <div className={classes.tableWrap}>
      {none && <p className={classes.none} data-testid="table-none">No constraint bound in this month.</p>}
      <div className={classes.scroll}>
        <table className={classes.table} data-testid="constraints-table">
          <thead>
            <tr>
              <th scope="col">Constraint</th>
              <th scope="col" className={classes.right}>Hours this month</th>
              <th scope="col" className={classes.right}>Mean shadow</th>
              <th scope="col" className={classes.hideNarrow}>{year} by month</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => {
              const price = c.meanShadow[mi];
              const line = lineOrInterface(c);
              return (
                <tr key={c.id} data-selected={c.id === selected || undefined} data-idle={c.hours[mi] === 0 || undefined} data-testid="constraint-row">
                  <th scope="row">
                    <button type="button" className={classes.pick} aria-pressed={c.id === selected} onClick={() => onSelect(c.id)}>
                      <span className={classes.cName}>{c.name}</span>
                      {line && <span className={classes.cSub}>{line}</span>}
                    </button>
                  </th>
                  <td className={classes.right}>
                    <span className={classes.hoursBar} style={{ width: `${(c.hours[mi] / peak) * 100}%` }} aria-hidden="true" />
                    <span className={classes.num}>{num(c.hours[mi])}</span>
                  </td>
                  <td className={`${classes.right} ${classes.num}`}>{price === null ? '–' : `${usd(price, 2)}`}</td>
                  <td className={classes.hideNarrow}><Sparkline hours={c.hours} year={year} mark={mi} last={last} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > TABLE_ROWS && (
        <button type="button" className={classes.more} onClick={() => setAll((v) => !v)} aria-expanded={all}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>
      )}
    </div>
  );
}
