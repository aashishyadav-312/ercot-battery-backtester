// The range simulator (v7 Step 6). For a developer or lender deciding on a node: how much can this battery earn in a bad, a middle and
// a good year, and how much does the answer move if more batteries arrive nearby? A range from resampled past months, never a forecast.
// Props are fixed by the report page (Step 5): `<RangeCard code dur />`. The "more batteries nearby" choice lives in the address (`rs`).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Group, Progress, ScrollArea, SegmentedControl, Skeleton, Stack, Table, Text } from '@mantine/core';
import { Card, type CsvData } from '../../components/Card';
import { usd } from '../../data/format';
import { RTCB_GO_LIVE } from '../../v4/config';
import { useHashQuery } from '../../v6/scenario/useScenario';
import { useLive } from '../data/live';
import { DOTS, SPREAD_CUTS, type SpreadCut } from './config';
import { parseCut, writeCut } from './cut';
import { DotPlot, type PlotRow } from './DotPlot';
import { reportYears, valuesFromReport, type Dur, type RangeReport, type Strategy } from './monthly';
import { dotValues, monthBlockRange, type RangeResult, type YearValues } from './ranges';
import { useRerun } from './useRerun';

export interface RangeCardProps { code: string; dur: Dur }

type Pair = Record<Strategy, YearValues>;
interface Computed { plan: RangeResult | null; pf: RangeResult | null; values: Pair }

const compute = (values: Pair): Computed => ({ plan: monthBlockRange(values.plan), pf: monthBlockRange(values.pf), values });
const fromReport = (r: RangeReport, dur: Dur): Pair => ({ plan: valuesFromReport(r, dur, 'plan'), pf: valuesFromReport(r, dur, 'pf') });

/** Actual past years as sums of their twelve months. A year with a month missing (a partial year) is left out: its total is not comparable. */
export function pastYears(values: YearValues): { year: number; value: number }[] {
  return Object.entries(values)
    .filter(([, m]) => m.length === 12 && m.every((v) => typeof v === 'number'))
    .map(([y, m]) => ({ year: Number(y), value: (m as number[]).reduce((a, b) => a + b, 0) }))
    .sort((a, b) => a.year - b.year);
}

const span = (years: number[]) => (years.length > 1 ? `${years[0]} to ${years[years.length - 1]}` : String(years[0] ?? ''));
const WRAP = { whiteSpace: 'normal', verticalAlign: 'bottom' } as const;
const perMonth = (v: number) => v / 12;

export function RangeCard({ code, dur }: RangeCardProps) {
  const { data: report, error, loading } = useLive<RangeReport>(code ? `reports/nodes/${code}.json` : null);
  const cut = parseCut(useHashQuery());
  const [replay, setReplay] = useState(0);

  const base = useMemo(() => (report ? compute(fromReport(report, dur)) : null), [report, dur]);
  const rerun = useRerun(report, dur, cut);
  const rerunComputed = useMemo(() => (cut > 0 && rerun.status === 'done' && rerun.pf && rerun.plan ? compute({ plan: rerun.plan, pf: rerun.pf }) : null), [cut, rerun.status, rerun.pf, rerun.plan]);

  // What is on screen: the file's range at 0%, the rerun once it is done, and the last answer while a rerun is working.
  const latest = useRef<Computed | null>(null);
  const shown: Computed | null = cut === 0 ? base : rerunComputed ?? latest.current ?? base;
  useEffect(() => { latest.current = shown; });
  const running = cut > 0 && rerun.status === 'running';

  // The hub's own range over all its years, when its history starts before the node's.
  const nodeYears = report ? reportYears(report, dur) : [];
  const hubCode = report?.hub && report.hub !== code ? report.hub : undefined;
  const hub = useLive<RangeReport>(hubCode ? `reports/nodes/${hubCode}.json` : null).data;
  const hubValues = hub ? valuesFromReport(hub, dur, 'plan') : undefined;
  const hubYears = hubValues ? Object.keys(hubValues).map(Number).sort((a, b) => a - b) : [];
  const hubRange = useMemo(() => (hubValues && hubYears.length && nodeYears.length && hubYears[0] < nodeYears[0] ? monthBlockRange(hubValues) : null), [hub, dur, report]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <Skeleton height={320} radius="md" data-testid="range-loading" />;
  if (error || !report) return <Text c="dimmed" size="sm" data-testid="range-missing">No range for this node yet.</Text>;
  const view = shown ?? base;
  if (!view) return null;
  if (!view.plan && !view.pf) {
    return (
      <Card title="Revenue range from past years" subtitle="Needs at least two years of prices for most months.">
        {() => <Text size="sm" data-testid="range-none">Not enough history for a range at this node and battery length.</Text>}
      </Card>
    );
  }

  const ref = view.plan ?? view.pf!;
  const rows: PlotRow[] = [];
  const add = (id: string, title: string, note: string, tone: PlotRow['tone'], r: RangeResult | null, v: YearValues) => {
    if (r) rows.push({ id, title, note, tone, values: dotValues(r.totals, DOTS), p90: r.p90, p50: r.p50, p10: r.p10, past: pastYears(v) });
  };
  add('plan', 'Plan', 'day-ahead plan, settled in real time', 'plan', view.plan, view.values.plan);
  add('pf', 'Perfect foresight', 'knows every price', 'foresight', view.pf, view.values.pf);
  if (hubRange && hubCode) {
    rows.push({ id: 'hub', title: `Hub ${hubCode}`, note: `plan, ${span(hubYears)}`, tone: 'hub', ghost: true, values: dotValues(hubRange.totals, DOTS), p90: hubRange.p90, p50: hubRange.p50, p10: hubRange.p10, past: pastYears(hubValues!) });
  }

  const tableRows: { id: string; name: string; r: RangeResult }[] = [];
  if (view.plan) tableRows.push({ id: 'plan', name: 'Plan', r: view.plan });
  if (view.pf) tableRows.push({ id: 'pf', name: 'Perfect foresight', r: view.pf });

  const years = ref.years;
  const mixesRtcb = !!report.through && report.through >= RTCB_GO_LIVE && years.length > 1 && years[0] < Number(RTCB_GO_LIVE.slice(0, 4)) + 1;
  const csv = (): CsvData => ({
    filename: `${code}-${dur}h-range${cut ? `-spread-cut-${cut}` : ''}.csv`,
    headers: ['strategy', 'spread_cut_percent', 'p90_downside_usd_per_kw_yr', 'p50_usd_per_kw_yr', 'p10_upside_usd_per_kw_yr', 'p90_usd_per_kw_month', 'p50_usd_per_kw_month', 'p10_usd_per_kw_month'],
    rows: tableRows.map(({ name, r }) => [name, cut, r.p90, r.p50, r.p10, perMonth(r.p90), perMonth(r.p50), perMonth(r.p10)]),
  });
  const label = `Range of yearly revenue at ${code}, ${dur} hour battery: P90 downside ${usd(ref.p90, 0)}, P50 ${usd(ref.p50, 0)}, P10 upside ${usd(ref.p10, 0)} dollars per kilowatt-year.`;

  return (
    <div data-testid="range-card" data-code={code} data-dur={dur} data-cut={cut}>
      <Card
        title="Revenue range from past years"
        subtitle={`Each dot is one of ${DOTS} resampled years of ${code} with a ${dur} hour battery. Further right is more revenue, in $/kW-yr.`}
        look={`Half of the resampled years earn at least ${usd(ref.p50, 0)}/kW-yr; one in ten earns less than ${usd(ref.p90, 0)}.`}
        csv={csv}
        footer={
          <Text size="xs" c="dimmed" mt="sm" lh="md" data-testid="range-method">
            Each dot is one year built by picking each calendar month from a random year on file ({span(years)}).
            {mixesRtcb && ' Months after RTC+B and before it are mixed.'} Years with a month missing are not ticked below the dots.
            The range comes from past prices, not a forecast.
          </Text>
        }
      >
        {() => (
          <Stack gap="md">
            <Group justify="space-between" align="flex-end" gap="md" wrap="wrap">
              <Stack gap={6} maw="100%">
                <Text size="sm" fw={620} id="rs-label">More batteries nearby: daily spread</Text>
                <SegmentedControl
                  aria-labelledby="rs-label"
                  value={String(cut)}
                  onChange={(v) => writeCut(Number(v) as SpreadCut)}
                  data={SPREAD_CUTS.map((c) => ({ value: String(c), label: c === 0 ? 'As is' : `${c}% less` }))}
                  size="md"
                  styles={{ label: { minHeight: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', paddingInline: 6 }, root: { maxWidth: '100%' } }}
                />
              </Stack>
              <Button variant="subtle" color="gray" size="compact-md" mih={44} onClick={() => setReplay((n) => n + 1)} aria-label="Replay the resampled years falling into place">
                Replay
              </Button>
            </Group>

            {cut > 0 && (
              <Text size="sm" role="status" data-testid="range-banner" style={{ borderLeft: '3px solid var(--mantine-color-yellow-6)', paddingLeft: 10 }}>
                What-if on past prices: daily spreads cut by {cut}%. Not a forecast.
              </Text>
            )}
            {cut > 0 && rerun.status === 'running' && (
              <Stack gap={4} aria-live="polite" data-testid="range-progress">
                <Text size="xs" c="dimmed">Rerunning {rerun.years.length} {rerun.years.length === 1 ? 'year' : 'years'} with the smaller spread</Text>
                <Group gap="md" wrap="wrap">
                  {rerun.years.map((y) => (
                    <Group key={y.year} gap={6} wrap="nowrap" data-testid={`range-year-${y.year}`}>
                      <Text size="xs" className="tnum">{y.year}</Text>
                      <Progress value={y.progress * 100} w={64} size="sm" aria-label={`${y.year} solved`} />
                      <Text size="xs" c="dimmed" w={28}>{y.done ? 'done' : ''}</Text>
                    </Group>
                  ))}
                </Group>
              </Stack>
            )}
            {cut > 0 && rerun.status === 'error' && (
              <Text size="sm" c="var(--down)" role="alert">Could not rerun the years: {rerun.error}. The range below is for the spread as it was.</Text>
            )}

            <DotPlot rows={rows} dimmed={running} replayKey={replay} label={label} />

            <Text size="xs" c="dimmed" mb={-8}>Revenue in $/kW-yr, and per month underneath.</Text>
            <ScrollArea type="auto">
              <Table verticalSpacing={6} horizontalSpacing="xs" fz="sm" data-testid="range-table">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th scope="col" style={WRAP}>Strategy</Table.Th>
                    <Table.Th scope="col" ta="right" style={WRAP}>P90 (downside)</Table.Th>
                    <Table.Th scope="col" ta="right" style={WRAP}>P50</Table.Th>
                    <Table.Th scope="col" ta="right" style={WRAP}>P10 (upside)</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {tableRows.map(({ id, name, r }) => (
                    <Table.Tr key={id} data-testid={`range-row-${id}`} data-p90={r.p90} data-p50={r.p50} data-p10={r.p10}>
                      <Table.Th scope="row" style={WRAP}>{name}</Table.Th>
                      {[r.p90, r.p50, r.p10].map((v, i) => (
                        <Table.Td key={i} ta="right" className="tnum">
                          {usd(v, 0)}
                          <Text component="span" size="xs" c="dimmed" display="block">{usd(perMonth(v), 1)}/mo</Text>
                        </Table.Td>
                      ))}
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </ScrollArea>
          </Stack>
        )}
      </Card>
    </div>
  );
}
