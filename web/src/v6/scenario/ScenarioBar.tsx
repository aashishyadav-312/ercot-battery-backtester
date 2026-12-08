import { useMemo, useState } from 'react';
import { Button, Group, NativeSelect, NumberInput, Popover, Stack } from '@mantine/core';
import { LIMITS, type CustomForm } from '../../custom/params';
import { LocationPicker } from './LocationPicker';
import { useCatalog } from './catalog';
import { useScenario } from './useScenario';
import { useCoverage } from './useCoverage';
import classes from './ScenarioBar.module.css';

/**
 * "HB_WEST · 2025 · 100 MW / 2 h · 85% · $10/MWh". A part of a year shows its dates instead of the year, and a whole year whose
 * prices stop early (`last`, the last day with prices) says it is year to date.
 */
export function scenarioSummary(f: CustomForm, last?: string): string {
  const year = f.startDate.slice(0, 4);
  const full = f.startDate === `${year}-01-01` && f.endDate === `${year}-12-31`;
  const period = !full ? `${f.startDate} to ${f.endDate}` : last && last < f.endDate ? `${year} YTD, to ${last}` : year;
  return [f.location, period, `${f.powerMw} MW / ${f.durationH} h`, `${f.rtePct}%`, `$${f.degCost}/MWh`].join(' · ');
}

/** Years to offer for a location, newest first; the scenario's own year is always among them. */
export function yearChoices(years: number[] | undefined, current: number): number[] {
  return [...new Set([...(years ?? []), current])].sort((a, b) => b - a);
}

const num = (v: string | number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/**
 * One compact row that says which battery at which place is on screen, with an Edit popover. It reads and writes the address, so
 * every page that shows it (Day, Markets) and the links between pages stay in step. Edits apply with the Apply button or Enter.
 */
export function ScenarioBar() {
  const { form, set } = useScenario();
  const catalog = useCatalog();
  const coverage = useCoverage();
  const last = coverage?.find((c) => c.location === form.location && c.year === Number(form.startDate.slice(0, 4)))?.last;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(form);
  const year = Number(draft.startDate.slice(0, 4));
  const years = useMemo(() => yearChoices(catalog?.find((l) => l.code === draft.location)?.years, year), [catalog, draft.location, year]);

  const toggle = () => {
    if (!open) setDraft(form);
    setOpen(!open);
  };
  const pickYear = (y: number) => setDraft({ ...draft, startDate: `${y}-01-01`, endDate: `${y}-12-31` });
  const pickLocation = (location: string) => {
    const ys = catalog?.find((l) => l.code === location)?.years;
    const y = ys?.length && !ys.includes(year) ? ys[ys.length - 1] : year;
    setDraft({ ...draft, location, startDate: `${y}-01-01`, endDate: `${y}-12-31` });
  };
  const apply = () => { set(draft); setOpen(false); };

  return (
    <div className={classes.bar} data-testid="scenario-bar">
      <span className={classes.summary}>{scenarioSummary(form, last)}</span>
      <Popover opened={open} onChange={setOpen} position="bottom-end" width={320} trapFocus withArrow shadow="md">
        <Popover.Target>
          <Button variant="default" size="sm" onClick={toggle} aria-expanded={open} aria-haspopup="dialog" className={classes.edit}>Edit</Button>
        </Popover.Target>
        <Popover.Dropdown>
          <form onSubmit={(e) => { e.preventDefault(); apply(); }} aria-label="Edit the scenario">
            <Stack gap="sm">
              <LocationPicker value={draft.location} onChange={pickLocation} />
              <NativeSelect label="Year" size="sm" data={years.map(String)} value={String(year)} onChange={(e) => pickYear(Number(e.currentTarget.value))} />
              <Group grow gap="sm" align="flex-start">
                <NumberInput label="Power (MW)" size="sm" min={LIMITS.powerMw.min} max={LIMITS.powerMw.max} allowDecimal={false} value={draft.powerMw} onChange={(v) => setDraft({ ...draft, powerMw: num(v, draft.powerMw) })} />
                <NumberInput label="Length (h)" size="sm" min={LIMITS.durationH.min} max={LIMITS.durationH.max} step={0.5} decimalScale={1} value={draft.durationH} onChange={(v) => setDraft({ ...draft, durationH: num(v, draft.durationH) })} />
              </Group>
              <Group grow gap="sm" align="flex-start">
                <NumberInput label="Round trip (%)" size="sm" min={LIMITS.rtePct.min} max={LIMITS.rtePct.max} allowDecimal={false} value={draft.rtePct} onChange={(v) => setDraft({ ...draft, rtePct: num(v, draft.rtePct) })} />
                <NumberInput label="Wear ($/MWh)" size="sm" min={LIMITS.degCost.min} max={LIMITS.degCost.max} allowDecimal={false} value={draft.degCost} onChange={(v) => setDraft({ ...draft, degCost: num(v, draft.degCost) })} />
              </Group>
              <Group justify="flex-end" gap="xs">
                <Button variant="subtle" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" size="sm">Apply</Button>
              </Group>
            </Stack>
          </form>
        </Popover.Dropdown>
      </Popover>
    </div>
  );
}
