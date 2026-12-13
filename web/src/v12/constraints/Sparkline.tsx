// Twelve small bars: binding hours by month. Pure SVG so it can sit in a table row or a report card. `mark` (0 to 11) is drawn in the
// highlight colour: the month on screen, or the busiest month.
import { MONTHS, num } from '../../data/format';
import { SPARK } from './config';
import classes from './Constraints.module.css';

interface Props {
  hours: readonly number[];
  year: number;
  mark?: number;
  /** Months after this one (0 to 11) have no data yet and are drawn as gaps. */
  last?: number;
}

export function Sparkline({ hours, year, mark, last = 11 }: Props) {
  const peak = Math.max(...hours, 0);
  const slot = (SPARK.w - SPARK.gap * 11) / 12;
  const busiest = peak > 0 ? hours.indexOf(peak) : -1;
  const label = peak > 0 ? `Binding hours by month in ${year}: busiest ${MONTHS[busiest]} with ${num(peak)} hours.` : `Did not bind in ${year}.`;
  return (
    <svg className={classes.spark} viewBox={`0 0 ${SPARK.w} ${SPARK.h}`} role="img" aria-label={label} data-testid="sparkline" preserveAspectRatio="none">
      {hours.map((h, i) => {
        const bar = peak > 0 ? Math.max(h > 0 ? SPARK.gap : 0, (h / peak) * SPARK.h) : 0;
        const x = i * (slot + SPARK.gap);
        return i > last ? (
          <rect key={i} x={x} y={SPARK.h - SPARK.gap} width={slot} height={SPARK.gap} className={classes.sparkGap} />
        ) : (
          <rect key={i} x={x} y={SPARK.h - bar} width={slot} height={bar} rx={1} className={classes.sparkBar} data-on={i === mark || undefined}>
            <title>{`${MONTHS[i]} ${year}: ${num(h)} h`}</title>
          </rect>
        );
      })}
    </svg>
  );
}
