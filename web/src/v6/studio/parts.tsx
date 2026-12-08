// Parts of the Studio page that moved here unchanged from pages/Studio.tsx when Studio became live (v6 Step 4): the choice chips,
// the number field, the two totals, the duration trade-off, the operating figures and the "Compare presets" section (Step 8 replaces it).
import { NumberInput } from '@mantine/core';
import { fmtDate, num as fnum, pct, usd } from '../../data/format';
import { locName } from '../../data/site';
import type { IndexRun, NodeSelection, Run } from '../../data/types';
import { compareRows, durationTradeoff, money, nearest, totals, batteryDiffers } from '../../data/studio';
import { PRECOMPUTED, type CustomForm } from '../../custom/params';
import { NodeHubCard } from '../../components/cards';
import type { KpiChips } from '../whatif/delta';
import { ChipView } from '../whatif/Chip';
import { PER_KW_PER_YEAR, TERMS } from '../../copy/terms';
import classes from '../../pages/Studio.module.css';

export function Choice<T extends string | number>({ label, options, value, onPick, name }: {
  label: string; name: string; options: { value: T; label: string }[]; value: T | null; onPick: (v: T) => void;
}) {
  return (
    <div className={classes.choices} role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)} type="button" className={classes.choice} aria-pressed={value === o.value}
          onClick={() => onPick(o.value)} data-testid={`${name}-${o.value}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Num({ label, value, onChange, lim, step, prefix, suffix, hint, testId }: {
  label: string; value: number; onChange: (v: number) => void; lim: { min: number; max: number }; step: number;
  prefix?: string; suffix?: string; hint?: string; testId: string;
}) {
  return (
    <NumberInput
      label={label} description={hint} value={value} onChange={(v) => typeof v === 'number' && onChange(v)}
      min={lim.min} max={lim.max} step={step} prefix={prefix} suffix={suffix} allowNegative={false} clampBehavior="blur"
      inputMode="decimal" classNames={{ label: classes.label, description: classes.hint }} data-testid={testId}
    />
  );
}

export function Bar({ label, value, share, tone, testId }: { label: string; value: string; share: number; tone: 'green' | 'blue' | 'grey'; testId?: string }) {
  return (
    <div className={classes.hbar}>
      <div className={classes.hbarHead}><span>{label}</span><span className={classes.mono} data-tone={tone} data-testid={testId}>{value}</span></div>
      <div className={classes.barTrack} aria-hidden="true"><div className={classes.fill} data-tone={tone} style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }} /></div>
    </div>
  );
}

function periodLabel(run: Run) {
  const { first_day: a, last_day: b } = run.meta;
  return !run.metrics.annualized && a.endsWith('01-01') && b.endsWith('12-31') ? `a year (${a.slice(0, 4)})` : `${fmtDate(a)} to ${fmtDate(b)}`;
}

export function TotalsCard({ run, powerMw, chips }: { run: Run; powerMw: number; chips?: KpiChips | null }) {
  const t = totals(run, powerMw);
  const max = Math.max(t.pfYear, t.daYear ?? 0);
  const ann = t.annualized ? ' (annualized)' : '';
  return (
    <section className={classes.card} aria-labelledby="totals-title">
      <h2 id="totals-title" className={classes.visuallyHidden}>Revenue, perfect foresight and day-ahead plan</h2>
      <div className={classes.totals}>
        <div>
          <p className={classes.eyebrowMuted}>{TERMS.perfectForesight.label}, {periodLabel(run)}</p>
          <p className={classes.money} data-tone="green" data-testid="total-pf">{money(t.pf)}</p>
          <p className={classes.monoSmall}>{usd(t.pfYear, 1)} {PER_KW_PER_YEAR}{ann}</p>
          <ChipView chip={chips?.pf} id="pf" />
          <p className={classes.small}>An upper bound no operator can reach.</p>
        </div>
        <div>
          <p className={classes.eyebrowMuted}>{TERMS.dayAheadPlan.label}, {periodLabel(run)}</p>
          <p className={classes.money} data-tone="blue" data-testid="total-da">{money(t.da)}</p>
          <p className={classes.monoSmall}>{usd(t.daYear, 1)} {PER_KW_PER_YEAR}{ann}{t.kept != null && <> · <span data-testid="kept">{pct(t.kept)}</span> {TERMS.captureRate.label.toLowerCase()}</>}</p>
          <ChipView chip={chips?.da} id="da" />
          <p className={classes.small}>Planned the day before on day-ahead prices, settled in real time.</p>
        </div>
      </div>
      <Bar label={`${TERMS.perfectForesight.label}, ${TERMS.revenueUnit.label}`} value={usd(t.pfYear, 1)} share={max > 0 ? t.pfYear / max : 0} tone="green" />
      {t.daYear != null && <Bar label={`${TERMS.dayAheadPlan.label}, ${TERMS.revenueUnit.label}`} value={usd(t.daYear, 1)} share={max > 0 ? t.daYear / max : 0} tone="blue" />}
      {t.kept != null && (
        <p className={classes.small}>{TERMS.captureRate.label} compares the two on the {fnum(run.metrics.da_days_matched ?? run.meta.days_solved)} days both strategies solved.</p>
      )}
    </section>
  );
}

export function DurationCard({ index, form, onPick, whatIf = false }: { index: IndexRun[]; form: CustomForm; onPick: (h: number) => void; whatIf?: boolean }) {
  const year = Number(form.startDate.slice(0, 4));
  const deg = nearest(form.degCost, PRECOMPUTED.degs);
  const rows = durationTradeoff(index, form.location, year, deg);
  if (!rows.length) return null;
  const max = Math.max(...rows.map((r) => r.pf));
  const differs = batteryDiffers(form) || deg !== form.degCost;
  return (
    <section className={classes.card} aria-labelledby="duration-title">
      <h2 id="duration-title" className={classes.cardTitle}>Duration trade-off</h2>
      <p className={classes.meta}>Precomputed · {locName(form.location)} · {year}{rows[0].annualized ? ' (annualized)' : ''} · {usd(deg, 0)}/MWh · {TERMS.revenueUnit.label} · $/kWh</p>
      <ul className={classes.durList}>
        {rows.map((r) => (
          <li key={r.hours}>
            <button type="button" className={classes.durRow} aria-pressed={r.hours === form.durationH} onClick={() => onPick(r.hours)} data-testid={`dur-row-${r.hours}`}>
              <Bar
                label={`${r.hours} hour${r.hours === 1 ? '' : 's'}`} value={`${usd(r.pf, 1)} · ${usd(r.perKwh, 1)}/kWh`}
                share={r.pf / max} tone={r.hours === form.durationH ? 'blue' : 'grey'}
              />
            </button>
          </li>
        ))}
      </ul>
      <p className={classes.small}>
        Longer batteries earn more per kW and less per kWh of storage. Pick a row to load it.
        {differs && ` These rows are the precomputed runs (${PRECOMPUTED.rtePct}% round trip, empty start, ${usd(deg, 0)}/MWh), not your other inputs.`}
        {whatIf && ' They are on the real prices, without the what-if.'}
      </p>
    </section>
  );
}

export function OperatedCard({ run, chips }: { run: Run; chips?: KpiChips | null }) {
  const m = run.metrics;
  const stats: { label: string; value: string; sub: string; id: string; chip?: KpiChips[keyof KpiChips] }[] = [
    { id: 'cycles', chip: chips?.cycles, label: 'Cycles a year', value: fnum(m.cycles_per_year, 0), sub: `full charge and discharge${m.annualized ? ', annualized' : ''}` },
    { id: 'buy', chip: chips?.buy, label: 'Avg charge price', value: usd(m.avg_charge_price, 0), sub: 'per MWh' },
    { id: 'sell', chip: chips?.sell, label: 'Avg discharge price', value: usd(m.avg_discharge_price, 0), sub: 'per MWh' },
    { id: 'spread', chip: chips?.spread, label: 'Spread captured', value: usd(m.avg_spread_captured, 0), sub: 'per MWh, discharge minus charge' },
    { id: 'top10', chip: chips?.top10, label: TERMS.top10DayShare.label, value: pct(m.top10_day_share), sub: "of the period's revenue" },
    ...(m.da_losing_days != null ? [{ id: 'losing', chip: chips?.losing, label: 'Day-ahead losing days', value: fnum(m.da_losing_days), sub: `of ${fnum(m.da_days_matched)} scheduled` }] : []),
  ];
  return (
    <section className={classes.card} aria-labelledby="operated-title">
      <h2 id="operated-title" className={classes.cardTitle}>How it operated</h2>
      <dl className={classes.stats}>
        {stats.map((s) => (
          <div key={s.id}>
            <dt className={classes.eyebrowMuted}>{s.label}</dt>
            <dd className={classes.statValue} data-testid={`op-${s.id}`}>{s.value}</dd>
            <dd className={classes.statSub}>{s.sub}</dd>
            {s.chip && <dd><ChipView chip={s.chip} id={s.id} /></dd>}
          </div>
        ))}
      </dl>
    </section>
  );
}

export function CompareSection({ index, nodes, form, onPick }: { index: IndexRun[]; nodes: NodeSelection | null; form: CustomForm; onPick: (loc: string) => void }) {
  const year = Number(form.startDate.slice(0, 4));
  const duration = nearest(form.durationH, PRECOMPUTED.durations);
  const deg = nearest(form.degCost, PRECOMPUTED.degs);
  const rows = compareRows(index, nodes, year, duration, deg);
  const sel = { location: form.location, duration, year, deg };
  const ends = [...new Set(rows.map((r) => r.lastDay))].sort();
  return (
    <section className={classes.section} aria-labelledby="compare-title">
      <p className={classes.eyebrow}>Compare presets</p>
      <h2 id="compare-title" className={classes.h2}>Every location with the same battery</h2>
      <p className={classes.sub}>
        {duration}-hour battery · {year}{rows.some((r) => r.annualized) ? ` (annualized, runs end ${ends.map(fmtDate).join(' or ')})` : ''} ·{' '}
        {usd(deg, 0)}/MWh degradation · {PRECOMPUTED.rtePct}% round trip. Ranked by perfect foresight, {TERMS.revenueUnit.label}. Pick a location to load it.
      </p>
      <div className={classes.card}>
        <div className={classes.tableBox} tabIndex={0} role="region" aria-label="Every-location comparison table, scrolls sideways when it does not fit">
          <table className={classes.table} data-testid="compare-table">
            <thead>
              <tr>
                <th scope="col">#</th><th scope="col">Location</th>
                <th scope="col" className={classes.num}>{TERMS.perfectForesight.label}</th><th scope="col" className={classes.num}>{TERMS.dayAheadPlan.label}</th>
                <th scope="col" className={classes.num}>{TERMS.captureRate.label}</th><th scope="col" className={classes.num}>{TERMS.top10DayShare.label}</th>
                <th scope="col" className={classes.num}>vs its hub</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.location} data-on={r.location === form.location || undefined} data-testid={`cmp-${r.location}`}>
                  <td className={classes.num}>{i + 1}</td>
                  <th scope="row">
                    <button type="button" className={classes.rowBtn} onClick={() => onPick(r.location)} aria-pressed={r.location === form.location}>
                      <span>{locName(r.location)}</span> <span className={classes.code}>{r.location} · {r.type === 'hub' ? 'hub' : 'node'}</span>
                    </button>
                  </th>
                  <td className={classes.num}>{usd(r.pf, 1)}</td>
                  <td className={classes.num}>{usd(r.da, 1)}</td>
                  <td className={classes.num}>{pct(r.kept)}</td>
                  <td className={classes.num}>{pct(r.top10)}</td>
                  <td className={classes.num}>{r.vsHub != null ? `${fnum(r.vsHub, 2)}x ${r.hub}` : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={classes.small}>
          Node vs hub divides two detailed runs; the hub runs use ERCOT's archive prices, as in finding 6. The Atlas divides by the all-node
          run's hub figures instead, so its ratios can differ slightly.
        </p>
      </div>
      <div className={classes.full}><NodeHubCard sel={sel} index={index} nodes={nodes} /></div>
    </section>
  );
}
