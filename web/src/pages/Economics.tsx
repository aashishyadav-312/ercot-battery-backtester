import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Group, NumberInput, Paper, SegmentedControl, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { Card, type CsvData } from '../components/Card';
import { Chart, axisBase, tooltipBase, type ChartTheme } from '../components/Chart';
import { Info } from '../components/Info';
import { Kpi } from '../components/Kpi';
import { useApp } from '../state';
import { PageHeader } from './RunHeader';
import { DEFAULTS, compute, tollPerKwMonth, tornado, type Assumptions, type Resource } from '../data/economics';
import { fmtDate, num, pct, usd } from '../data/format';
import { locFull } from '../data/site';
import { economicsVerdict } from '../data/notes';
import { TERMS } from '../copy/terms';
import { V4 } from '../v4/flag';
import { V5 } from '../config/features';
import { useEconStack } from '../v4/useEconStack';
import { getDcCase } from '../v4/dc/dcCase';
import {
  REV_LABEL, TCOS_LABEL, economicsDuration, effectiveSource, revOptions, revenueOf, sourceDetail,
  type DcCase, type Offered, type PlanSource,
} from '../v4/revenueSource';
import { revealFocused } from '../shell/panelScroll';
import { initialForm } from '../data/studio';
import { parseForm, toParams, type CustomForm } from '../custom/params';
import { ScenarioBar } from '../v6/scenario/ScenarioBar';
import { useHashQuery, writeScenario } from '../v6/scenario/useScenario';
import { parseWhatIf } from '../v6/solve/whatif';
import { BestLength } from '../v6/sizing/BestLength';
import { RangeCard } from '../v6/sizing/RangeCard';
import { FADE, POWER_COST, SIZING_DURATIONS } from '../v6/sizing/config';
import { SOLVE_POWER_MW, useCoverage, useRuns, useScenarioRevenue } from '../v6/sizing/runs';
import {
  RANGE_LABEL, bestLength, lengthRows, parseEconHash, pick, rangeAcrossYears, rangeOutputs, withEconParams,
  type EconParams, type EconSource, type YearRevenue,
} from '../v6/sizing/sizing';
import { TOLL_NOTE, whatIfNote } from '../v6/sizing/text';
import classes from './Economics.module.css';

/**
 * The revenue-source choice lives in the URL (rev, src, dc; v6 adds rev=range). Changing it rewrites the URL in place, so Back still
 * leaves the page.
 */
function useRevParams(): [EconParams, (patch: Partial<EconParams>) => void] {
  const [p, setP] = useState(() => parseEconHash(window.location.hash));
  useEffect(() => {
    const on = () => setP(parseEconHash(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const update = useCallback((patch: Partial<EconParams>) => {
    const next = { ...parseEconHash(window.location.hash), ...patch };
    window.history.replaceState(null, '', withEconParams(window.location.hash, next));
    setP(next);
  }, []);
  return [p, update];
}

/** Inputs as typed on screen: rates in percent, everything else in its own unit. */
interface Form {
  costPerKwh: number; omPerKwYr: number; augCostPerKwh: number; augYear: number; lifeYears: number;
  discountPct: number; itcPct: number; haircutPct: number; declinePct: number;
  /** v6 Step 9. */
  powerCostPerKw: number; fadePct: number;
}
const FORM_DEFAULTS: Form = {
  costPerKwh: DEFAULTS.costPerKwh, omPerKwYr: DEFAULTS.omPerKwYr, augCostPerKwh: DEFAULTS.augCostPerKwh, augYear: DEFAULTS.augYear,
  lifeYears: DEFAULTS.lifeYears, discountPct: DEFAULTS.discountRate * 100, itcPct: DEFAULTS.itc * 100,
  haircutPct: DEFAULTS.haircut * 100, declinePct: DEFAULTS.decline * 100,
  powerCostPerKw: POWER_COST.defaultPerKw, fadePct: FADE.defaultPct,
};
const toAssumptions = (f: Form): Assumptions => ({
  costPerKwh: f.costPerKwh, omPerKwYr: f.omPerKwYr, augCostPerKwh: f.augCostPerKwh, augYear: f.augYear, lifeYears: f.lifeYears,
  discountRate: f.discountPct / 100, itc: f.itcPct / 100, haircut: f.haircutPct / 100, decline: f.declinePct / 100,
  powerCostPerKw: f.powerCostPerKw, fade: f.fadePct / 100,
});

/** "2025", or "Jan 1, 2026 to Oct 30, 2026" for a period that is not a whole year. */
function periodLabel(f: CustomForm): string {
  const y = f.startDate.slice(0, 4);
  return f.startDate === `${y}-01-01` && f.endDate === `${y}-12-31` ? y : `${fmtDate(f.startDate)} to ${fmtDate(f.endDate)}`;
}

// Kept at module level so the inputs survive a trip to another page and back.
let remembered: Form = FORM_DEFAULTS;

function Field({ label, term, value, onChange, suffix, prefix, min = 0, max, step = 1, decimals = 0, hint }: {
  label: string; term: string; value: number; onChange: (v: number) => void; suffix?: string; prefix?: string;
  min?: number; max?: number; step?: number; decimals?: number; hint?: string;
}) {
  return (
    <NumberInput
      label={<Group gap={2} wrap="nowrap" component="span" style={{ display: 'inline-flex' }}>{label}<Info terms={term} size={14} /></Group>}
      description={hint}
      value={value} onChange={(v) => onChange(typeof v === 'number' ? v : 0)}
      min={min} max={max} step={step} decimalScale={decimals} fixedDecimalScale={false} suffix={suffix} prefix={prefix}
      allowNegative={false} clampBehavior="strict" size="sm" inputMode="decimal"
    />
  );
}

function Inputs({ form, set, reset }: { form: Form; set: (p: Partial<Form>) => void; reset: () => void }) {
  return (
    <Paper withBorder p={{ base: 'md', sm: 'lg' }} component="section" aria-label="Assumptions" className={classes.assumptions} onFocus={revealFocused}>
      <Group justify="space-between" mb="md">
        <Title order={2} fz={17} fw={620}>Assumptions</Title>
        <Button variant="subtle" color="gray" size="compact-sm" onClick={reset}>Reset to defaults</Button>
      </Group>
      <SimpleGrid cols={{ base: 1, xs: 2, md: 1 }} spacing="md" verticalSpacing="md">
        <Field label="Energy cost (installed)" term="installed_cost" prefix="$" suffix="/kWh" value={form.costPerKwh} onChange={(v) => set({ costPerKwh: v })} max={5000} step={10} />
        <Field label="Power cost" term="installed_cost" prefix="$" suffix="/kW" value={form.powerCostPerKw} onChange={(v) => set({ powerCostPerKw: v })} max={POWER_COST.max} step={POWER_COST.step} hint="Added to energy cost × duration; 0 = none" />
        <Field label="Fixed O&M" term="fixed_om" prefix="$" suffix="/kW-yr" value={form.omPerKwYr} onChange={(v) => set({ omPerKwYr: v })} max={500} />
        <Field label="Augmentation cost" term="augmentation" prefix="$" suffix="/kWh" value={form.augCostPerKwh} onChange={(v) => set({ augCostPerKwh: v })} max={5000} step={5} />
        <Field label="Augmentation year" term="augmentation" value={form.augYear} onChange={(v) => set({ augYear: v })} max={40} hint="0 = none" />
        <Field label="Project life" term="project_life" suffix=" years" value={form.lifeYears} onChange={(v) => set({ lifeYears: v })} min={1} max={40} />
        <Field label="Discount rate" term="discount_rate" suffix="%" value={form.discountPct} onChange={(v) => set({ discountPct: v })} max={50} step={0.5} decimals={1} />
        <Field label="Investment tax credit" term="itc" suffix="%" value={form.itcPct} onChange={(v) => set({ itcPct: v })} max={90} step={5} decimals={1} hint="Your input; no tax law is built in" />
        <Field label="Revenue haircut" term="revenue_haircut" suffix="%" value={form.haircutPct} onChange={(v) => set({ haircutPct: v })} max={100} step={5} decimals={1} />
        <Field label="Annual revenue decline" term="revenue_decline" suffix="%/yr" value={form.declinePct} onChange={(v) => set({ declinePct: v })} max={50} step={0.5} decimals={1} />
        <Field label="Capacity fade" term="augmentation" suffix="%/yr" value={form.fadePct} onChange={(v) => set({ fadePct: v })} max={FADE.max} step={FADE.step} decimals={1} hint="Revenue falls in proportion; augmentation restores it" />
      </SimpleGrid>
    </Paper>
  );
}

function TornadoCard({ rows, base, scenario }: { rows: ReturnType<typeof tornado>; base: number; scenario: string }) {
  // Row order: echarts draws a category axis bottom-up, so reverse to put the largest swing on top.
  const build = useMemo(() => {
    const ordered = [...rows].reverse();
    const lo = ordered.map((r) => Math.min(r.npvLow, r.npvHigh) - base);
    const hi = ordered.map((r) => Math.max(r.npvLow, r.npvHigh) - base);
    return (t: ChartTheme) => ({
      grid: { left: 8, right: 16, top: 28, bottom: 28, containLabel: true },
      legend: { top: 0, left: 0, icon: 'circle', itemWidth: 8, itemHeight: 8, itemGap: 16, textStyle: { color: t.muted, fontSize: 11 } },
      tooltip: {
        ...tooltipBase(t), trigger: 'axis', axisPointer: { type: 'shadow' },
        formatter: (p: { dataIndex: number }[]) => {
          const r = ordered[p[0].dataIndex];
          return `<b>${r.label}</b><br/>${r.lowText}: NPV ${usd(r.npvLow, 0)}/kW<br/>${r.highText}: NPV ${usd(r.npvHigh, 0)}/kW<br/>Base: ${usd(base, 0)}/kW`;
        },
      },
      xAxis: {
        type: 'value', ...axisBase(t), name: 'Change in NPV, $/kW', nameLocation: 'middle', nameGap: 26,
        axisLabel: { ...axisBase(t).axisLabel, formatter: (v: number) => (v > 0 ? `+${v}` : `${v}`) },
      },
      yAxis: { type: 'category', data: ordered.map((r) => r.label), ...axisBase(t), axisLabel: { ...axisBase(t).axisLabel, margin: 8, color: t.text } },
      series: [
        { name: 'NPV falls', type: 'bar', stack: 'swing', data: lo, barMaxWidth: 20, itemStyle: { color: t.orange } },
        {
          name: 'NPV rises', type: 'bar', stack: 'swing', data: hi, barMaxWidth: 20, itemStyle: { color: t.green },
          markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: t.grey[1], type: 'solid', width: 1 }, data: [{ xAxis: 0 }] },
        },
      ],
    });
  }, [rows, base]);
  const csv = (): CsvData => ({
    filename: 'economics_sensitivity.csv',
    headers: ['input', 'lower_value', 'npv_at_lower_usd_per_kw', 'higher_value', 'npv_at_higher_usd_per_kw', 'base_npv_usd_per_kw'],
    rows: rows.map((r) => [r.label, r.lowText, Math.round(r.npvLow * 100) / 100, r.highText, Math.round(r.npvHigh * 100) / 100, Math.round(base * 100) / 100]),
  });
  return (
    <Card
      title="What moves NPV most" terms="tornado"
      subtitle={`Each input moved down and up on its own, others held · base NPV ${usd(base, 0)}/kW · ${scenario}`} csv={csv}
    >
      {(ex) => <Chart build={build} height={ex ? '70vh' : 360} label="Sensitivity tornado chart of net present value" />}
    </Card>
  );
}

export default function Economics() {
  const { index } = useApp();
  const query = useHashQuery();
  const coverage = useCoverage();
  // The scenario is the shared one in the address (v6): any location, year and battery. A link without dates opens the year's
  // precomputed range when there is one, as Studio does, so the two pages show the same numbers for the same address.
  const scenario: CustomForm = useMemo(
    () => (coverage && index ? initialForm(query, coverage, index) : parseForm(query, [])),
    [query, coverage, index],
  );
  const whatIf = useMemo(() => parseWhatIf(query), [query]);
  const wiNote = whatIfNote(whatIf);
  const ready = !!coverage && !!index;
  const [form, setForm] = useState<Form>(remembered);
  const [params, setParams] = useRevParams();
  const set = (p: Partial<Form>) => setForm((f) => (remembered = { ...f, ...p }));
  const reset = () => setForm((remembered = FORM_DEFAULTS));
  const assumptions = useMemo(() => toAssumptions(form), [form]);

  const main = useScenarioRevenue(ready ? scenario : null, whatIf, index ?? null);
  const rev0 = main.revenue;
  const hasDa = rev0?.da != null;
  const use: PlanSource = params.plan === 'da' && hasDa ? 'da' : 'pf';
  const year = Number(scenario.startDate.slice(0, 4));

  // Revenue source (v4): Energy is the default; Full stack and Data Center site are offered only when their data exists.
  const stackRes = useEconStack(year, scenario.durationH, use, scenario.location, V4);
  const dcCase: DcCase | null = useMemo(() => {
    if (!V4) return null;
    const mem = getDcCase();
    if (params.dc != null) {
      const same = !!mem && Math.abs(mem.perKwYr - params.dc) < 0.01;
      // V5: the link says which transmission charge rule the case was run under (tcos=12cp); missing means 4CP.
      const tcos = V5 && params.tcos === '12cp' ? ('12cp' as const) : undefined;
      return {
        perKwYr: params.dc, label: same ? mem!.label : `Data Center case from the link${tcos ? `, ${TCOS_LABEL[tcos]}` : ''}`,
        durationH: params.dcDur ?? (same ? mem!.durationH : undefined), ...(tcos ? { tcos } : {}),
      };
    }
    return mem;
  }, [params.dc, params.dcDur, params.tcos]);
  const offered: Offered = { stack: stackRes.offered?.row ?? null, stackMeta: stackRes.offered?.meta ?? null, dc: dcCase };

  // v6: Range across years, offered when the location has prices for two or more years.
  const yearsHere = useMemo(
    () => (coverage ?? []).filter((c) => c.location === scenario.location).sort((a, b) => a.year - b.year),
    [coverage, scenario.location],
  );
  const rangeOffered = yearsHere.length >= 2;
  const options: EconSource[] = [...revOptions(offered), ...(rangeOffered ? (['range'] as const) : [])];
  const stackPending = V4 && params.rev === 'stack' && stackRes.status === 'loading';
  const rangeOn = params.rev === 'range' && rangeOffered;
  const rev: EconSource = rangeOn ? 'range' : effectiveSource(params.rev === 'range' ? 'energy' : params.rev, offered);
  const revOld = rev === 'range' ? 'energy' : rev; // what the v4 helpers know about
  const detail = sourceDetail(revOld, offered, use);

  // While the Data Center site is the source, the battery is the case's, so its duration (MWh / MW) sets the installed cost.
  // Changing the scenario's duration leaves the case behind: the page goes back to Energy.
  const [seenDur, setSeenDur] = useState(scenario.durationH);
  useEffect(() => {
    if (seenDur === scenario.durationH) return;
    setSeenDur(scenario.durationH);
    if (params.rev === 'dc') setParams({ rev: 'energy' });
  }, [scenario.durationH]); // eslint-disable-line react-hooks/exhaustive-deps

  // Range: the same battery for every year with prices, each over the days that year has.
  const rangeList = useMemo(
    () => (rangeOn ? yearsHere.map((c) => toParams({ ...scenario, powerMw: SOLVE_POWER_MW, startDate: c.first, endDate: c.last })) : null),
    [rangeOn, yearsHere, scenario],
  );
  const rangeBatch = useRuns(rangeList, whatIf);
  const range = useMemo(() => {
    if (!rangeOn || rangeBatch.done < rangeBatch.total || !rangeBatch.total) return null;
    const ys: YearRevenue[] = yearsHere.map((c, i) => {
      const r = rangeBatch.results[i]!;
      const { revenue, cycles } = pick(r, use);
      return { year: c.year, revenue, cycles, partial: r.annualized, first: r.first, last: r.last };
    });
    return rangeAcrossYears(ys);
  }, [rangeOn, rangeBatch, yearsHere, use]);

  // Best length: the scenario at every duration in the list.
  const sizingList = useMemo(
    () => (ready ? SIZING_DURATIONS.map((d) => toParams({ ...scenario, powerMw: SOLVE_POWER_MW, durationH: d })) : null),
    [ready, scenario],
  );
  const sizing = useRuns(sizingList, whatIf);
  const lengths = useMemo(
    () => lengthRows(SIZING_DURATIONS.map((d, i) => ({ durationH: d, revenue: sizing.results[i] })), assumptions, use),
    [sizing.results, assumptions, use],
  );
  const best = bestLength(lengths);

  const base = rev0 ? pick(rev0, use) : null;
  const resource: Resource | undefined = rev === 'range'
    ? (range ? { durationH: scenario.durationH, revenuePerKwYr: range.mid.revenue, cyclesPerYear: range.mid.cycles } : undefined)
    : base && !stackPending ? {
      durationH: economicsDuration(revOld, dcCase, scenario.durationH),
      revenuePerKwYr: revenueOf(revOld, base.revenue, offered),
      cyclesPerYear: base.cycles,
    } : undefined;
  const out = useMemo(() => resource && compute(assumptions, resource), [assumptions, resource?.durationH, resource?.revenuePerKwYr, resource?.cyclesPerYear]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => resource && tornado(assumptions, resource), [assumptions, resource?.durationH, resource?.revenuePerKwYr, resource?.cyclesPerYear]); // eslint-disable-line react-hooks/exhaustive-deps
  const rangeOuts = useMemo(() => (range ? rangeOutputs(range, assumptions, scenario.durationH) : null), [range, assumptions, scenario.durationH]);

  const scenarioText = `${locFull(scenario.location)} · ${resource?.durationH ?? scenario.durationH}h · ${periodLabel(scenario)}`;
  const yr1 = resource ? resource.revenuePerKwYr * (1 - form.haircutPct / 100) : undefined;
  const life = Math.max(1, Math.round(form.lifeYears));
  const ann = !!rev0?.annualized && rev === 'energy';
  const planName = use === 'da' ? TERMS.dayAheadPlan.label : TERMS.perfectForesight.label;
  // The what-if changes the solved energy revenue only; the precomputed stack and a Data Center case keep their own figures.
  const wiLine = wiNote && (rev === 'stack' || rev === 'dc' ? `${wiNote} It applies to Best length and the energy revenue, not to ${REV_LABEL[rev]}.` : wiNote);
  const setDuration = (d: number) => writeScenario({ ...scenario, durationH: d }, whatIf);

  return (
    <Stack gap="lg">
      <PageHeader title="Economics">
        <Text size="lg" c="dimmed" maw={760} lh={1.5}>
          Turn the backtested revenue for your battery and place into project metrics: the best length, net present value, IRR, payback,
          levelized cost and the energy cost at which the project breaks even. Everything is per kW of power capacity.
        </Text>
      </PageHeader>
      <ScenarioBar />
      <Alert color="yellow" variant="light" title="Illustrative screening model, not investment advice." styles={{ title: { fontSize: 15 } }}>
        Defaults are placeholders, not quotes or forecasts. The model has no debt, income tax, depreciation, inflation, salvage value or
        merchant-risk premium, and {rev === 'stack'
          ? 'the revenue is energy plus ancillary services from the backtest, with no allowance for prices falling as more batteries bid.'
          : rev === 'dc'
            ? `the revenue is the Data Center case you ran, including the ${dcCase?.tcos === '12cp' ? '12CP (proposed)' : '4CP'} and reliability values you set.`
            : 'the revenue is energy arbitrage only.'} Change every input to your own view.
      </Alert>
      {main.status === 'error' && <Text c="var(--down)">Could not run this scenario: {main.error}</Text>}

      <BestLength
        rows={lengths} best={best} batch={sizing} currentDurationH={scenario.durationH} onUse={setDuration}
        costPerKwh={form.costPerKwh} powerCostPerKw={form.powerCostPerKw}
        onCost={(v) => set({ costPerKwh: v })} onPower={(v) => set({ powerCostPerKw: v })}
        revenueName={planName} scenario={`${locFull(scenario.location)}, ${periodLabel(scenario)}, ${planName.toLowerCase()}`} whatIfNote={wiNote ?? undefined}
      />

      <Paper withBorder p={{ base: 'md', sm: 'lg' }} component="section" aria-label="Revenue source">
        <Group justify="space-between" align="flex-end" gap="md">
          <div>
            <Group gap={4}>
              <Text fw={620} c="bright">Revenue source</Text>
              <Info terms={['perfect_foresight', 'capture_rate', 'revenue_haircut']} />
            </Group>
            <Text size="sm" c="dimmed" mt={2} maw={640} lh={1.45}>
              {rev === 'range' && !range ? 'Solving each past year…' : resource ? (
                <>
                  {scenarioText}: <b className="tnum">{usd(resource.revenuePerKwYr, 1)}/kW-yr</b> before haircut
                  {rev === 'range' && range ? ` (${RANGE_LABEL.toLowerCase()}: the middle case, ${range.mid.label})` : rev === 'energy' ? '' : ` (${detail.label})`}
                  {ann && rev0 ? ` (annualized from ${fmtDate(rev0.first)} to ${fmtDate(rev0.last)})` : ''}
                  {rev !== 'range' && detail.yearNote ? ` (${detail.yearNote})` : ''}.
                  {rev === 'stack' && detail.split && <> Energy <b className="tnum">{usd(detail.split.energy, 1)}</b> plus ancillary services <b className="tnum">{usd(detail.split.ancillary, 1)}</b>.</>}
                  {' '}After a {pct(form.haircutPct / 100, 0)} haircut, year 1 revenue is <b className="tnum">{usd(yr1, 1)}/kW-yr</b>.
                  {rev !== 'range' && detail.upperBoundNote && <> {detail.upperBoundNote}</>}
                  {rev !== 'range' && detail.extra && <> {detail.extra}</>}
                </>
              ) : 'Loading…'}
            </Text>
            {wiLine && <Text size="sm" mt={4} fw={560} data-testid="econ-whatif">{wiLine}</Text>}
          </div>
          <Group gap="sm" justify="flex-end">
            {options.length > 1 && (
              <SegmentedControl
                value={rev} onChange={(v) => setParams({ rev: v as EconSource, ...(v === 'dc' && dcCase ? { dc: dcCase.perKwYr, dcDur: dcCase.durationH ?? null } : {}) })}
                aria-label="Revenue" data-testid="rev-pill"
                data={options.map((o) => ({ value: o, label: o === 'range' ? RANGE_LABEL : REV_LABEL[o] }))}
              />
            )}
            <SegmentedControl
              value={use} onChange={(v) => setParams({ plan: v as PlanSource })} aria-label="Revenue source"
              data={[{ value: 'pf', label: TERMS.perfectForesight.label }, { value: 'da', label: TERMS.dayAheadPlan.label, disabled: !hasDa }]}
            />
          </Group>
        </Group>
        {main.stale && <Text size="xs" c="dimmed" mt={6} aria-live="polite">Updating for the new inputs…</Text>}
      </Paper>

      {rev === 'range' && (
        <Paper withBorder p={{ base: 'md', sm: 'lg' }} component="section" aria-labelledby="range-title">
          <Title order={2} id="range-title" fz={17} fw={620} mb={4}>{RANGE_LABEL}</Title>
          <Text size="sm" c="dimmed" mb="sm" maw={720} lh={1.45}>
            Low, middle and high: the lowest, middle and highest past year of revenue at this place, each costed with your assumptions.
            The tiles below use the middle case.
          </Text>
          <RangeCard range={range} outs={rangeOuts} batch={rangeBatch} durationH={scenario.durationH} revenueName={planName} />
        </Paper>
      )}

      <SimpleGrid cols={{ base: 1, md: 3 }} spacing="lg" style={{ alignItems: 'start' }}>
        <Inputs form={form} set={set} reset={reset} />
        <Stack gap="lg" style={{ gridColumn: 'span 2' }} className="econ-main">
          <SimpleGrid cols={{ base: 2, sm: 3 }} spacing={{ base: 'sm', sm: 'lg' }}>
            <Kpi
              label="NPV" term="npv" unit="$/kW" value={out && usd(out.npv, 0)}
              hint={out && `${out.npv >= 0 ? 'Earns more' : 'Earns less'} than a ${num(form.discountPct, 1)}% return over ${life} years.`}
            />
            <Kpi
              label="IRR" term="irr" value={out && (out.irr == null ? 'None' : pct(out.irr, 1))}
              hint={out && (out.irr == null ? 'Cash flows never recover the outlay at any rate.' : `Compared with your ${num(form.discountPct, 1)}% discount rate.`)}
            />
            <Kpi
              label="Simple payback" term="payback" value={out && (out.paybackYears == null ? 'Never' : num(out.paybackYears, 1))} unit={out?.paybackYears == null ? undefined : 'years'}
              hint={out && (out.paybackYears == null ? `Not recovered within ${life} years, undiscounted.` : `Undiscounted, of ${life}-year life.`)}
            />
            <Kpi
              label="Levelized cost" term="lcos" unit="$/MWh" value={out && (out.lcosPerMwh == null ? '–' : usd(out.lcosPerMwh, 0))}
              hint={out && 'Lifetime cost per MWh discharged, charging energy excluded.'}
            />
            <Kpi
              label="Breakeven capex" term="breakeven_capex" unit="$/kWh" value={out && (out.breakevenCapexPerKwh == null ? '–' : usd(out.breakevenCapexPerKwh, 0))}
              hint={out && out.breakevenCapexPerKwh != null && `Your energy cost is ${usd(form.costPerKwh, 0)}/kWh; NPV is zero at this cost.`}
            />
            <Kpi
              label="Net upfront cost" term="installed_cost" unit="$/kW" value={out && usd(out.netCapex, 0)}
              hint={resource && `${usd(form.costPerKwh, 0)}/kWh × ${resource.durationH} h${form.powerCostPerKw ? ` + ${usd(form.powerCostPerKw, 0)}/kW` : ''}${form.itcPct ? `, less ${num(form.itcPct, 1)}% tax credit` : ''}.`}
            />
            <Kpi
              label="Toll equivalent" unit="$/kW-month" value={yr1 != null && out ? usd(tollPerKwMonth(yr1), 2) : undefined}
              hint={TOLL_NOTE}
            />
          </SimpleGrid>
          {out && <Text size="sm" c="dimmed" lh={1.45} data-testid="econ-verdict">{economicsVerdict(out, { source: revOld, stackOffered: !!offered.stack })}</Text>}
          {rows && out && <TornadoCard rows={rows} base={out.npv} scenario={scenarioText} />}
        </Stack>
      </SimpleGrid>

      <Paper withBorder p={{ base: 'md', sm: 'lg' }} component="section" aria-label="How this is calculated">
        <Title order={2} fz={20} mb="sm" style={{ letterSpacing: '-0.014em' }}>How this is calculated</Title>
        <Stack gap={8} maw={820}>
          <Text size="sm" lh={1.55}>
            <b>Cash flows (per kW).</b> Year 0 is the energy cost × duration plus the power cost, less the tax credit. Each year 1 to N earns
            the backtested revenue × (1 − haircut), shrunk by the annual decline after year 1 and by the capacity fade, less fixed O&amp;M;
            the augmentation payment lands in its year. Amounts are in constant dollars, discounted at the end of each year.
          </Text>
          <Text size="sm" lh={1.55}>
            <b>Revenue.</b> The backtest is one historical period, so it is treated as the first-year revenue. A past year is not a forecast:
            spreads moved a lot between years, and a partial year is scaled to 365 days. The haircut and decline are the levers for that
            uncertainty, not measured values. <b>{RANGE_LABEL}</b> runs every past year with prices at this place and shows the lowest, middle
            and highest; it is a range of past years, not a probability.
          </Text>
          <Text size="sm" lh={1.55}>
            <b>Capacity fade</b> is a simplification: revenue, and the energy discharged for levelized cost, fall in proportion to the capacity
            left, and the augmentation brings capacity back to where it started. <b>Best length</b> runs the same battery at each duration and
            costs each with your inputs; per kW, a longer battery earns more but costs more.
          </Text>
          <Text size="sm" lh={1.55}>
            <b>Levelized cost</b> divides discounted lifetime costs by discounted MWh discharged (cycles per year × duration).
            <b> Breakeven capex</b> is the energy cost at which NPV is zero, exact because NPV is linear in it. <b>Sensitivity</b> moves one input
            at a time by the stated step; it does not show interactions. <b>Toll equivalent</b> is year-one revenue divided by 12.
          </Text>
        </Stack>
      </Paper>
    </Stack>
  );
}
