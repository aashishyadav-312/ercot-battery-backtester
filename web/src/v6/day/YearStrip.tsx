import { useEffect, useMemo, useRef } from 'react';
import { Card } from '../../components/Card';
import { MONTHS, fmtDate, usd } from '../../data/format';
import { stripLevel } from './dayModel';
import classes from './Day.module.css';

export interface StripDay {
  date: string;
  /** What the day earned; null when it has no result (not solved yet, skipped or no prices). */
  revenue: number | null;
}

interface Props {
  days: StripDay[];
  selected: string | null;
  onOpen: (date: string) => void;
  /** The ten best days, best first. */
  best: { date: string; revenue: number }[];
  hrefFor: (date: string) => string;
  powerMw: number;
  strategyLabel: string;
  /** Heading and subtitle, when the strip is not the year of a scenario (V8: a battery's actual days). */
  title?: string;
  subtitle?: string;
}

/** Month names under the strip, each as wide as its run of days. */
export function monthSpans(dates: string[]): { label: string; count: number }[] {
  const out: { label: string; count: number; key: string }[] = [];
  for (const d of dates) {
    const key = d.slice(0, 7);
    const last = out[out.length - 1];
    if (last?.key === key) last.count++;
    else out.push({ key, label: MONTHS[Number(d.slice(5, 7)) - 1], count: 1 });
  }
  return out;
}

/**
 * One thin cell per day of the scenario, coloured by the day's revenue; a click opens that day. It fills in as the year run
 * finishes chunks, so it is useful while the run is still partial. Below it, ten chips jump to the ten best days.
 */
export function YearStrip({ days, selected, onOpen, best, hrefFor, powerMw, strategyLabel, title = 'The year, day by day', subtitle }: Props) {
  const max = useMemo(() => days.reduce((m, d) => (d.revenue != null && d.revenue > m ? d.revenue : m), 0), [days]);
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Keep the open day in view when the strip scrolls sideways on a narrow screen.
    current.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [selected]);
  const months = useMemo(() => monthSpans(days.map((d) => d.date)), [days]);
  const perKw = (r: number) => `${usd(r / (powerMw * 1000), 2)}/kW`;

  return (
    <Card
      title={title}
      subtitle={subtitle ?? `One cell per day, darker for a higher revenue (${strategyLabel}). Click a day to replay it.`}
      csv={() => ({ filename: 'revenue-by-day.csv', headers: ['date', 'revenue'], rows: days.map((d) => [d.date, d.revenue]) })}
      footer={
        best.length > 0 ? (
          <nav className={classes.chips} aria-label="Best days" style={{ marginTop: 14 }}>
            <span className={classes.chipsLabel}>Best days</span>
            {best.map((b) => (
              <a key={b.date} className={classes.chip} href={hrefFor(b.date)} aria-current={b.date === selected ? 'date' : undefined} title={`${fmtDate(b.date)}: ${usd(b.revenue, 0)}, ${perKw(b.revenue)}`}>
                {fmtDate(b.date).replace(/, \d{4}$/, '')}
              </a>
            ))}
          </nav>
        ) : undefined
      }
    >
      {() => (
        <div className={classes.stripWrap}>
          <div className={classes.strip} role="group" aria-label="Revenue by day">
            {days.map((d) => {
              const level = stripLevel(d.revenue, max);
              const empty = d.revenue == null;
              return (
                <button
                  key={d.date}
                  ref={d.date === selected ? current : undefined}
                  type="button"
                  className={classes.cell}
                  data-date={d.date}
                  data-empty={empty ? '' : undefined}
                  aria-current={d.date === selected ? 'date' : undefined}
                  aria-label={`${fmtDate(d.date)}${d.revenue == null ? ', no result' : `, ${usd(d.revenue, 0)}`}`}
                  title={`${fmtDate(d.date)}${d.revenue == null ? '' : `: ${usd(d.revenue, 0)} (${perKw(d.revenue)})`}`}
                  tabIndex={d.date === selected ? 0 : -1}
                  disabled={empty}
                  style={level > 0 ? { background: `color-mix(in srgb, var(--chart-green) ${Math.round(14 + 86 * level)}%, var(--line))` } : undefined}
                  onClick={() => onOpen(d.date)}
                />
              );
            })}
          </div>
          <div className={classes.months} aria-hidden="true">
            {/* min width keeps each label over its own days when the strip is wider than the screen and scrolls */}
            {months.map((m, i) => <span key={i} style={{ flex: `${m.count} 0 0`, minWidth: `calc(${m.count} * var(--cell-min))` }}>{m.count >= 12 ? m.label : ''}</span>)}
          </div>
        </div>
      )}
    </Card>
  );
}
