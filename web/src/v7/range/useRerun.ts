// "More batteries nearby": every year of the node on file goes through the v6 solver pool with the daily spread cut, then the
// months are rebuilt. A what-if on past prices, not a forecast.
import { useEffect, useRef, useState } from 'react';
import { FORM_DEFAULTS, toParams } from '../../custom/params';
import type { CustomParams } from '../../custom/runner';
import { runYear } from '../../v6/solve';
import { isAbort } from '../../v6/solve/pool';
import { monthlyFromDays, reportYears, type Dur, type RangeReport } from './monthly';
import type { YearValues } from './ranges';

/** Revenue per kW does not depend on the power the run is solved at (every constraint scales with it). */
export const RERUN_POWER_MW = FORM_DEFAULTS.powerMw;

/** The run for one year of a report: the site defaults (85% round trip, $10/MWh), the year's days up to the data's last day. */
export function yearParams(code: string, year: number, dur: Dur, through?: string): CustomParams {
  const last = through && Number(through.slice(0, 4)) === year ? through : `${year}-12-31`;
  return toParams({ ...FORM_DEFAULTS, location: code, durationH: dur, powerMw: RERUN_POWER_MW, startDate: `${year}-01-01`, endDate: last });
}

export interface YearProgress { year: number; progress: number; done: boolean }
export interface RerunState {
  status: 'idle' | 'running' | 'done' | 'error';
  years: YearProgress[];
  /** The rebuilt months, once every year is done. */
  pf?: YearValues;
  plan?: YearValues;
  error?: string;
}
const IDLE: RerunState = { status: 'idle', years: [] };

/** Spread scale for a cut in percent: 20 gives 0.8. */
export const spreadScaleFor = (cut: number) => (100 - cut) / 100;

/** Run every year of `report` for `dur` with the spread cut by `cut` percent. A cut of 0 runs nothing (the file already has it). */
export function useRerun(report: RangeReport | undefined, dur: Dur, cut: number): RerunState {
  const [state, setState] = useState<{ key: string; s: RerunState }>({ key: '', s: IDLE });
  const key = report && cut > 0 ? `${report.code}|${dur}|${cut}|${report.through ?? ''}|${reportYears(report, dur).join(',')}` : '';
  const live = useRef(0);

  useEffect(() => {
    if (!report || !key) return;
    const years = reportYears(report, dur);
    if (years.length === 0) { setState({ key, s: { status: 'done', years: [], pf: {}, plan: {} } }); return; }
    const token = ++live.current;
    const controller = new AbortController();
    const prog: YearProgress[] = years.map((year) => ({ year, progress: 0, done: false }));
    const pf: YearValues = {};
    const plan: YearValues = {};
    const push = (status: RerunState['status'], error?: string) =>
      live.current === token && setState({ key, s: { status, years: prog.map((p) => ({ ...p })), error, ...(status === 'done' ? { pf: { ...pf }, plan: { ...plan } } : {}) } });
    push('running');
    const whatIf = { spreadScale: spreadScaleFor(cut), dropTopDays: 0 };
    let remaining = years.length;
    years.forEach((year, i) => {
      runYear(yearParams(report.code, year, dur, report.through), {
        whatIf,
        lane: `range:${report.code}:${year}`,
        signal: controller.signal,
        onProgress: (p) => { prog[i].progress = p.progress; push('running'); },
      })
        .then((r) => {
          if (controller.signal.aborted) return;
          pf[String(year)] = monthlyFromDays(r.days, year, 'pf', RERUN_POWER_MW);
          plan[String(year)] = monthlyFromDays(r.days, year, 'plan', RERUN_POWER_MW);
          prog[i] = { year, progress: 1, done: true };
          remaining -= 1;
          push(remaining === 0 ? 'done' : 'running');
        })
        .catch((e: unknown) => {
          if (controller.signal.aborted || isAbort(e)) return;
          push('error', e instanceof Error ? e.message : String(e));
          controller.abort();
        });
    });
    return () => { controller.abort(); live.current++; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  return key && state.key === key ? state.s : key ? { status: 'running', years: report ? reportYears(report, dur).map((year) => ({ year, progress: 0, done: false })) : [] } : IDLE;
}
