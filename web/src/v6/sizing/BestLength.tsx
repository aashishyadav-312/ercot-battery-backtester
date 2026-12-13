// Best length (v6 Step 9): the scenario run at every duration in SIZING_DURATIONS, revenue and NPV by duration, the best length
// marked, breakeven energy cost by duration, and a button that sets the scenario's duration to the best one.
import { Button, Group, NumberInput, Progress, SimpleGrid, Text, Title } from '@mantine/core';
import { usd } from '../../data/format';
import { ChartCard } from '../ui/ChartCard';
import { POWER_COST, SIZING_DURATIONS } from './config';
import { powerCostNote } from './text';
import { breakevenOption, hoursLabel, lengthOption } from './charts';
import type { LengthRow } from './sizing';
import type { Batch } from './runs';

interface Props {
  rows: LengthRow[];
  best: LengthRow | null;
  batch: Batch;
  currentDurationH: number;
  onUse: (durationH: number) => void;
  costPerKwh: number;
  powerCostPerKw: number;
  onCost: (v: number) => void;
  onPower: (v: number) => void;
  /** "Perfect foresight" or "Day-ahead plan". */
  revenueName: string;
  scenario: string;
  /** Shown when a what-if is set. */
  whatIfNote?: string;
  /** v11: false for a length the caller cannot switch to; the button then stays off. Default: every length can be used. */
  canUse?: (durationH: number) => boolean;
}

const numberOr = (v: string | number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

export function BestLength(p: Props) {
  const { rows, best, batch } = p;
  const done = batch.total > 0 && batch.done === batch.total;
  const controls = (
    <>
      <NumberInput
        label="Energy cost" description="The installed cost, $/kWh" prefix="$" suffix="/kWh" size="sm" w={170}
        min={0} max={5000} step={10} allowNegative={false} clampBehavior="strict" value={p.costPerKwh} onChange={(v) => p.onCost(numberOr(v, p.costPerKwh))}
      />
      <NumberInput
        label="Power cost" description="Placeholder, $/kW" prefix="$" suffix="/kW" size="sm" w={170}
        min={POWER_COST.min} max={POWER_COST.max} step={POWER_COST.step} allowNegative={false} clampBehavior="strict"
        value={p.powerCostPerKw} onChange={(v) => p.onPower(numberOr(v, p.powerCostPerKw))}
      />
    </>
  );
  const status = batch.error
    ? <Text size="sm" c="var(--down)">Could not solve every length: {batch.error}</Text>
    : !done && <Group gap="sm" wrap="nowrap" aria-live="polite"><Text size="sm" c="dimmed">Solving {batch.done} of {batch.total} lengths</Text><Progress value={(batch.done / Math.max(1, batch.total)) * 100} w={140} size="sm" aria-label="Lengths solved" /></Group>;

  return (
    <section aria-labelledby="best-length-title" data-testid="best-length">
      <Group justify="space-between" align="flex-end" mb="sm" gap="sm">
        <div>
          <Title order={2} id="best-length-title" fz={20}>Best length</Title>
          <Text size="sm" c="dimmed" maw={720}>
            The same battery and place run at {SIZING_DURATIONS.map(hoursLabel).join(', ')}, then costed with your assumptions. {p.scenario}.
            {p.whatIfNote && <> {p.whatIfNote}</>}
          </Text>
        </div>
        {best && (
          <Group gap="sm" align="center">
            <Text size="sm" data-testid="best-length-line">
              Highest NPV: <b className="tnum">{hoursLabel(best.durationH)}</b>, <b className="tnum">{usd(best.npv, 0)}/kW</b>{done ? '' : ' so far'}.
              {done && best.npv < 0 && ' Every length loses money at these inputs; this one loses least.'}
            </Text>
            <Button size="sm" variant="light" onClick={() => p.onUse(best.durationH)} disabled={best.durationH === p.currentDurationH || (p.canUse ? !p.canUse(best.durationH) : false)}>
              {best.durationH === p.currentDurationH ? 'In use' : 'Use this length'}
            </Button>
          </Group>
        )}
      </Group>
      {status}
      <SimpleGrid cols={{ base: 1, md: 3 }} spacing="lg" mt="sm">
        <div style={{ gridColumn: 'span 2', minWidth: 0 }}>
          <ChartCard
            title="Revenue and NPV by length"
            subtitle={`Bars: ${p.revenueName.toLowerCase()} revenue in $/kW-yr before the haircut. Line: NPV per kW. The highlighted bar has the highest NPV.`}
            note="Per kW of power, so a longer battery costs more per kW. A backtest of past prices, not a forecast."
            option={lengthOption(rows, best, p.revenueName)} controls={controls} height={300}
            csv={() => (rows.length ? rows.map((r) => ({ duration_h: r.durationH, revenue_usd_per_kw_yr: r.revenuePerKwYr, npv_usd_per_kw: r.npv, irr: r.irr, breakeven_energy_cost_usd_per_kwh: r.breakevenPerKwh, highest_npv: r === best ? 1 : 0 })) : undefined)}
          />
        </div>
        <ChartCard
          title="Breakeven energy cost"
          subtitle="The energy cost at which NPV is zero, for each length. Green bars clear your energy cost (dashed line)."
          note={powerCostNote(p.powerCostPerKw)}
          option={breakevenOption(rows, p.costPerKwh)} height={300}
          csv={() => (rows.length ? rows.map((r) => ({ duration_h: r.durationH, breakeven_energy_cost_usd_per_kwh: r.breakevenPerKwh, energy_cost_usd_per_kwh: p.costPerKwh })) : undefined)}
        />
      </SimpleGrid>
    </section>
  );
}
