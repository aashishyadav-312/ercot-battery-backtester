// Toll vs merchant: the toll offer and its term, the fan chart of yearly merchant revenue with the toll over it, the share of resampled
// years that beat the toll, and the toll at which tolled equity equals merchant P50 equity.
import { useMemo } from 'react';
import { Slider } from '@mantine/core';
import { usd } from '../../data/format';
import { FIN_FIELDS } from '../config/finance';
import { ChartCard } from '../../v6/ui/ChartCard';
import { fanOption } from './charts';
import { BREAK_EVEN_MAX, MONTHS, SHARE_BAR_MIN, STYLE } from './config';
import { beatText, breakEvenText, tollLine, type DealView } from './model';
import { Num } from './Inputs';
import type { DealParams } from './address';
import classes from './Deal.module.css';

interface Props { p: DealParams; set: (patch: Partial<DealParams>) => void; view: DealView; resampledYears: number | null; locLabel: string }

/** Slider reaches a little past the upside year, so the toll can be pushed above every resampled year. */
const SLIDER_HEADROOM = 5;

export function TollCard({ p, set, view, resampledYears, locLabel }: Props) {
  const r = view.result;
  const T = FIN_FIELDS.tollPrice;
  const top = Math.min(T.max, Math.max(T.step, Math.ceil((view.range.p10 / MONTHS) * (SLIDER_HEADROOM + 1) / SLIDER_HEADROOM)));
  const option = useMemo(
    () => fanOption({ series: r.series, tollYears: Math.round(view.terms.tollTermYears), tollPerYear: view.toll * MONTHS }),
    [r.series, view.terms.tollTermYears, view.toll],
  );
  const beat = r.beatShare;
  return (
    <section className={classes.card} aria-label="Toll against merchant" data-testid="deal-toll">
      <div className={classes.sectionHead}>
        <h2 className={classes.h2}>Toll against merchant</h2>
        <p className={classes.sub}>
          Is this toll better than running the battery on the market? Merchant revenue is drawn as a band from P90 (downside) to P10 (upside) with the P50 line, after the yearly decline and fade. The toll is the flat orange line.
        </p>
      </div>

      <div className={classes.tollRow}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Num
            id="tp" label="Toll offer" value={view.toll} min={T.min} max={T.max} step={T.step} prefix="$" suffix="/kW-month" decimals={2} assumption={p.tp === null}
            onCommit={(v) => set({ tp: v })}
            note={p.tp === null ? 'Starting point: the node’s downside year over twelve. No public toll price was found.' : undefined}
          />
          <Slider
            aria-label="Toll offer, dollars per kW-month" min={T.min} max={top} step={T.step} value={Math.min(view.toll, top)} label={null} size="sm"
            onChange={(v) => set({ tp: v })} data-testid="deal-toll-slider"
          />
        </div>
        <Num
          id="tt" label="Toll term" value={p.tt} min={FIN_FIELDS.tollTerm.min} max={FIN_FIELDS.tollTerm.max} step={FIN_FIELDS.tollTerm.step} suffix=" years" decimals={0}
          onCommit={(v) => set({ tt: Math.round(v) })} note="After the term the battery earns merchant revenue."
        />
      </div>

      <p className={classes.sentence} data-testid="deal-toll-line">{tollLine(view)}</p>

      <div className={classes.shareRow}>
        <div className={classes.stat} data-testid="deal-beat">
          <span className={classes.lab}>Merchant beat the toll</span>
          <span className={classes.statValue} data-accent data-testid="deal-beat-value">{beat === null ? '–' : `${Math.round(beat * 100)}%`}</span>
          {beat !== null && (
            <span className={classes.shareTrack} aria-hidden="true"><span className={classes.shareFill} style={{ ['--w' as string]: String(Math.max(SHARE_BAR_MIN, beat)) }} /></span>
          )}
          <span className={classes.statText} data-testid="deal-beat-text">{beatText(beat, resampledYears)}</span>
        </div>
        <div className={classes.stat} data-testid="deal-breakeven">
          <span className={classes.lab}>Break-even toll</span>
          <span className={classes.statValue} data-testid="deal-breakeven-value">{r.breakEvenToll === null ? '–' : `${usd(r.breakEvenToll, 2)}`}</span>
          <span className={classes.statText}>{breakEvenText(r.breakEvenToll, BREAK_EVEN_MAX)}</span>
        </div>
      </div>

      <ChartCard
        title={`Yearly revenue at ${locLabel}: merchant against the toll`}
        subtitle="Merchant revenue each year as a band from P90 (downside) to P10 (upside), with P50, and the toll. Dollars per kW of power."
        note="Merchant years are rearranged past years, not a forecast. The toll is flat and does not fade."
        option={option} height={STYLE.fanHeight}
        csv={() => r.series.p50.map((_, i) => ({
          year: i + 1, merchant_p90_usd_per_kw: round2(r.series.p90[i]), merchant_p50_usd_per_kw: round2(r.series.p50[i]), merchant_p10_usd_per_kw: round2(r.series.p10[i]),
          toll_usd_per_kw: i + 1 <= Math.round(view.terms.tollTermYears) ? round2(view.toll * MONTHS) : null,
        }))}
      />
    </section>
  );
}

const round2 = (v: number) => Math.round(v * 100) / 100;
