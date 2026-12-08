// The Compare section of Studio (v6 Step 8): the main scenario and up to three others side by side, a table of six figures, and two
// overlaid lines (revenue by month, running total). Each other scenario is a `useRun` of its own: place, year and duration come from
// `cmp`; every other input, and the what-if, is the main scenario's. It replaces "Compare presets" and "Hub vs the nodes near it".
import { useMemo } from 'react';
import { ScrollBox } from '../../components/ScrollBox';
import { MONTHS } from '../../data/format';
import type { Run } from '../../data/types';
import type { Coverage, CustomForm } from '../../custom/params';
import { axisBase, tooltipBase, legendBase, type ChartTheme } from '../../components/Chart';
import { useRun, type WhatIf } from '../solve';
import { ChartCard } from '../ui/ChartCard';
import { COMPARE_ROWS, DAY_AXIS, MAX_COMPARE, cumulativeLine, entryKey, entryLabel, entryParams, mainEntry, monthlyLine, periodText, type CompareEntry } from './model';
import classes from '../../pages/Studio.module.css';
import mine from '../whatif/WhatIf.module.css';

/** The solver runs at this power; the figures compared are per kW, which does not depend on it. */
const POWER = 100;

interface Col {
  key: string;
  entry: CompareEntry;
  main: boolean;
  run: Run | null;
  error: string | null;
  running: boolean;
}

interface Props {
  form: CustomForm;
  cmp: CompareEntry[];
  whatIf: WhatIf;
  coverage: Coverage[];
  /** The main scenario's result as Studio shows it; null while it loads. */
  mainRun: Run | null;
  onRemove: (i: number) => void;
  onMakeMain: (i: number) => void;
}

const SERIES = (t: ChartTheme) => [t.blue, t.orange, t.violet, t.cyan];

export function CompareSection({ form, cmp, whatIf, coverage, mainRun, onRemove, onMakeMain }: Props) {
  // Three runs always, one for each place `cmp` can hold: hooks cannot come and go with the list.
  const params = Array.from({ length: MAX_COMPARE }, (_, i) => (cmp[i] ? entryParams(form, cmp[i], coverage, POWER) : null));
  const a = useRun(params[0], whatIf);
  const b = useRun(params[1], whatIf);
  const c = useRun(params[2], whatIf);
  const states = [a, b, c];

  const cols: Col[] = [
    { key: 'main', entry: mainEntry(form), main: true, run: mainRun, error: null, running: !mainRun },
    ...cmp.map((entry, i) => {
      const s = states[i];
      const run = s.status === 'done' ? s.result?.run ?? null : null;
      return {
        key: entryKey(entry), entry, main: false, run,
        error: !params[i] ? `No prices for ${entry.location} in ${entry.year}.` : s.status === 'error' ? s.error ?? 'The run failed.' : null,
        running: !run && params[i] != null && s.status !== 'error',
      };
    }),
  ];
  const ready = cols.filter((x): x is Col & { run: Run } => x.run != null);
  const label = (x: Col) => `${x.main ? 'Main: ' : ''}${entryLabel(x.entry)}`;

  const monthly = useMemo(() => ready.map((x) => monthlyLine(x.run)), [ready.map((x) => x.key + x.run.meta.first_day).join('|'), ready.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const cumulative = useMemo(() => ready.map((x) => cumulativeLine(x.run)), [ready.map((x) => x.key + x.run.meta.first_day).join('|'), ready.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const lines = (data: (number | null)[][], axis: string[], axisLabel: (s: string) => string) => (t: ChartTheme) => {
    const colors = SERIES(t);
    return {
      grid: { left: 52, right: 14, top: 64, bottom: 30 },
      legend: { ...legendBase(t), data: ready.map(label) },
      tooltip: { ...tooltipBase(t), trigger: 'axis' },
      xAxis: { type: 'category', data: axis.map(axisLabel), boundaryGap: false, ...axisBase(t), splitLine: { show: false } },
      yAxis: { type: 'value', ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, formatter: '${value}' }, name: '$/kW', nameGap: 14 },
      series: ready.map((x, i) => ({
        name: label(x), type: 'line', showSymbol: axis.length < 20, symbolSize: 6, connectNulls: true,
        lineStyle: { width: x.main ? 3 : 2, color: colors[i % colors.length] }, itemStyle: { color: colors[i % colors.length] },
        data: data[i],
      })),
    };
  };
  const rowsFor = (data: (number | null)[][], axis: string[]) => () =>
    axis.map((k, n) => Object.fromEntries([['x', k], ...ready.map((x, i) => [label(x), data[i][n] == null ? null : +(data[i][n] as number).toFixed(4)])]));

  return (
    <section className={classes.resultSection} aria-labelledby="studio-compare-title" data-testid="section-compare" id="studio-compare">
      <h2 id="studio-compare-title" className={classes.h2}>Compare</h2>
      <p className={classes.sub}>
        The main scenario beside {cmp.length === 1 ? 'one other' : `${cmp.length} others`}. Each one shares the battery, the dates of the same year and the
        what-if; only the place, the year and the duration differ. The comparison is in the address, so a link keeps it.
      </p>
      <div className={classes.sectionBody}>
        <div className={classes.card}>
          <ScrollBox label="Comparison table, scrolls sideways when it does not fit">
            <table className={classes.table} data-testid="compare-table" style={{ minWidth: 520 }}>
              <thead>
                <tr>
                  <th scope="col"><span className={classes.visuallyHidden}>Figure</span></th>
                  {cols.map((x, i) => (
                    <th key={x.key} scope="col" data-testid={`compare-col-${i}`}>
                      <div className={mine.colHead}>
                        <span className={mine.name}>{entryLabel(x.entry)}</span>
                        {x.main ? <span className={mine.tag}>Main scenario</span> : (
                          <span className={mine.acts}>
                            <button type="button" className={mine.mini} onClick={() => onMakeMain(i - 1)} data-testid={`make-main-${i - 1}`}>Make main</button>
                            <button type="button" className={mine.mini} onClick={() => onRemove(i - 1)} data-testid={`remove-${i - 1}`}>Remove</button>
                          </span>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COMPARE_ROWS.map((r) => (
                  <tr key={r.id}>
                    <th scope="row">{r.label}</th>
                    {cols.map((x) => (
                      <td key={x.key} className={classes.num} data-testid={`cmp-${r.id}-${x.key === 'main' ? 'main' : x.key}`}>
                        {x.run ? r.value(x.run) : x.error ? '–' : <span className={mine.pending}>…</span>}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <th scope="row">Days covered</th>
                  {cols.map((x) => <td key={x.key} className={classes.num}>{x.run ? periodText(x.run) : '–'}</td>)}
                </tr>
              </tbody>
            </table>
          </ScrollBox>
          {cols.filter((x) => x.error).map((x) => <p key={x.key} className={mine.err} role="alert">{entryLabel(x.entry)}: {x.error}</p>)}
          <p className={classes.small}>
            Dollars per kW of power capacity, so batteries of different sizes compare fairly. {whatIf.spreadScale !== 1 || whatIf.dropTopDays !== 0
              ? 'Every column has the what-if applied, on past prices, not a forecast.' : 'Backtest on past prices, not a forecast.'}
          </p>
        </div>
        {ready.length > 1 && (
          <>
            <ChartCard
              title="Revenue by month, compared" subtitle="$ per kW of power capacity in each month, perfect foresight, one line for each scenario."
              option={lines(monthly, MONTHS, (k) => k)} height={300}
              csv={rowsFor(monthly, MONTHS)}
            />
            <ChartCard
              title="Running total, compared" subtitle="Cumulative $ per kW through the year, perfect foresight, by day of the year."
              note="A line starts on the first day of its run."
              option={lines(cumulative, DAY_AXIS, (k) => k)} height={300}
              csv={rowsFor(cumulative, DAY_AXIS)}
            />
          </>
        )}
      </div>
    </section>
  );
}
