// Fleet > Overview (`#/fleet`). For asset managers and investors: how did each ERCOT battery do last month, against what its own
// node offered? A month picker drives four tiles, a bubble chart that can play month by month, the ranked table and "Fleet by month".
// Data: fleet/index.json and fleet/<YYYY-MM>.json on the shared data (scripts/build_fleet.py, V8 Step 2). Until they are published
// the page says so and still shows what the numbers will leave out.
import { useMemo } from 'react';
import { Alert, NativeSelect, Skeleton, Stack, Text } from '@mantine/core';
import { CardHeadingLevel } from '../../components/Card';
import { Kpi } from '../../components/Kpi';
import { num, pct, usd } from '../../data/format';
import { PageHeader } from '../../pages/RunHeader';
import { ByMonthCard } from './ByMonthCard';
import { BubbleCard } from './BubbleCard';
import { Caveats } from './Caveats';
import { FleetThrough } from './FleetThrough';
import { RankedTable } from './RankedTable';
import { useFleetIndex, useFleetMonths, useMonth } from './hooks';
import { coverageNote, monthLabel, prevMonth, summarize } from './model';
import classes from './Fleet.module.css';

const SAYS = 'All dollar figures here are estimates from public data. What they leave out is listed at the bottom of the page.';

function Header({ latest }: { latest?: string }) {
  return (
    <PageHeader title="Fleet">
      <Text c="dimmed" className={classes.lede}>
        For asset managers and investors: how did each ERCOT battery do last month, and how does that compare with what its own node offered?
        Every operating battery, every month, estimated from ERCOT&apos;s public 60-day disclosure.
      </Text>
      <div>{latest && <FleetThrough latest={latest} />}</div>
      <p className={classes.note}>{SAYS}</p>
    </PageHeader>
  );
}

/** "Up a little from Aug 2026" for a tile hint; empty when the month before is not loaded. */
const change = (now: number | null, before: number | null | undefined, from: string, fmt: (v: number) => string, unit = ''): string => {
  if (now == null || before == null) return '';
  const d = now - before;
  const word = d === 0 ? 'No change' : d > 0 ? 'Up' : 'Down';
  return d === 0 ? `No change from ${monthLabel(from)}.` : `${word} ${fmt(Math.abs(d))}${unit} from ${monthLabel(from)}.`;
};

export default function FleetPage() {
  const idx = useFleetIndex();
  return (
    <CardHeadingLevel.Provider value={2}>
      <Stack gap="lg" data-testid="fleet-page">
        {idx.status === 'loading' && (<><Header /><Skeleton h={120} radius="lg" aria-busy="true" /><Skeleton h={440} radius="lg" aria-busy="true" /></>)}
        {idx.status === 'missing' && (
          <>
            <Header />
            <Alert color="yellow" title="The fleet scorecard is not published yet" role="status" data-testid="fleet-missing">
              The monthly files this page reads are not on the site yet, so there are no batteries to show. Try again later. ({idx.reason})
            </Alert>
          </>
        )}
        {idx.status === 'ready' && <Loaded months={idx.index.months} latest={idx.index.latest} />}
        <Caveats assumptions={idx.status === 'ready' ? idx.index.assumptions : []} />
      </Stack>
    </CardHeadingLevel.Provider>
  );
}

function Loaded({ months, latest }: { months: string[]; latest: string }) {
  const { files, failed, pending } = useFleetMonths(months);
  const loaded = useMemo(() => months.filter((m) => files.has(m)), [months, files]);
  const [month, setMonth] = useMonth(months, latest);
  const file = files.get(month);
  const summary = useMemo(() => (file ? summarize(file.assets) : null), [file]);
  const before = prevMonth(months, month);
  const beforeSummary = useMemo(() => { const f = before ? files.get(before) : undefined; return f ? summarize(f.assets) : null; }, [before, files]);
  const note = file ? coverageNote(month, file) : null;

  return (
    <>
      <Header latest={latest} />
      <div className={classes.controls}>
        <NativeSelect
          label="Month" size="sm" value={month} onChange={(e) => setMonth(e.currentTarget.value)} data-testid="fleet-month"
          data={[...months].reverse().map((m) => ({ value: m, label: monthLabel(m) }))}
        />
        {(pending || failed.size > 0) && <Text size="sm" c="dimmed">{loaded.length} of {months.length} months loaded{failed.size ? `, ${failed.size} could not be read` : ''}</Text>}
      </div>
      {note && <div className={classes.coverage} role="note" data-testid="fleet-coverage">{note}</div>}

      {!file && !pending && <Alert color="yellow" title={`No data for ${monthLabel(month)}`} role="status">That month&apos;s file could not be read. Pick another month.</Alert>}
      <div className={classes.tiles} data-testid="fleet-tiles">
        <Kpi label="Median, estimated" value={summary?.medianPerKw == null ? undefined : usd(summary.medianPerKw, 2)} unit="/kW-month"
          hint={summary ? `Typical battery, all products. ${before ? change(summary.medianPerKw, beforeSummary?.medianPerKw, before, (v) => usd(v, 2)) : ''}` : undefined} />
        <Kpi label="Median energy capture" value={summary?.medianCapture == null ? undefined : pct(summary.medianCapture, 0)}
          hint={summary ? `Energy only, against what each node offered. ${before ? change(summary.medianCapture, beforeSummary?.medianCapture, before, (v) => { const n = Math.round(v * 100); return `${num(n, 0)} ${n === 1 ? 'point' : 'points'}`; }) : ''}` : undefined} />
        <Kpi label="Reporting" value={summary ? num(summary.mw) : undefined} unit="MW"
          hint={summary ? `${num(summary.n)} batteries with data this month, ${num(summary.ranked)} ranked.` : undefined} />
        <Kpi label="Top quarter starts at" value={summary?.topQuartile == null ? undefined : usd(summary.topQuartile, 2)} unit="/kW-month"
          hint={summary ? 'Estimated total a battery needs to be in the top 25% of the fleet.' : undefined} />
      </div>

      {pending && !loaded.length ? <Skeleton h={440} radius="lg" aria-busy="true" /> : <BubbleCard months={loaded} files={files} month={month} onMonth={setMonth} />}
      {file ? <RankedTable month={month} file={file} /> : pending ? <Skeleton h={360} radius="lg" aria-busy="true" /> : null}
      {loaded.length > 0 && <ByMonthCard months={loaded} files={files} month={month} onMonth={setMonth} />}
    </>
  );
}
