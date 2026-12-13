import { Suspense, lazy, useEffect, useState } from 'react';
import { Alert, Anchor, Badge, Flex, List, Paper, Stack, Table, Text, Title } from '@mantine/core';
import { PageHeader } from './RunHeader';
import { Section } from '../components/Section';
import { useApp } from '../state';
import { useSelectedRun } from '../hooks';
import { HUBS, loadAncillary } from '../data/loader';
import { fmtDate, num, pct, yearLabel } from '../data/format';
import { useMeta } from '../v7/data/live';
import { V7_TERMS } from '../v7/glossary';
import { COMPLETE_SHARE, DRAWS, MIN_MULTI_MONTHS } from '../v7/range/config';
import { locFull, zoneFull } from '../data/site';
import {
  assumptionRows, locationSentences, modoRows, partialYears, reserveRows, rtcLabel, shortDate, solverSentence,
  type AncillaryMeta,
} from '../data/method';
import { TERMS } from '../copy/terms';
import { V4, V5 } from '../config/features';
import { hashParam } from '../shell/route';
import { Limits } from './Learn';
import { TARGET_HIT_RATE, TRACK_DRAWS } from '../v13/track/config';
import { FEW_HOURS, FEW_HOURS_CUT, MIN_BINDING_HOURS as CONGESTION_MIN_HOURS, REPORT_ROWS as CONGESTION_ROWS } from '../v12/constraints/config';

const V4Method = lazy(() => import('../v4/method/V4Method'));
const V5Method = lazy(() => import('../v5/method/V5Method'));

function Sub({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Stack gap="xs">
      <Title order={3} fz={16}>{title}</Title>
      {children}
    </Stack>
  );
}

const MODO_LINKS = [
  { href: 'https://modoenergy.com/research/why-were-ercot-battery-revenues-so-low-in-2025-weather-energy-arbitrage-builodout', text: 'Modo Energy: Why were ERCOT battery revenues so low in 2025?', note: ' (Feb 3, 2026)' },
  { href: 'https://modoenergy.com/research/ercot-battery-energy-storage-revenues-h1-january-june-2024-owners-ancillary-services-arbitrage-bess-index-jupiter-power-key-capture', text: 'Modo Energy: ERCOT BESS revenues H1 2024', note: '' },
  { href: 'https://modoenergy.com/research/ercot-battery-revenue-benchmark-november-2025-battery-energy-storage-bess-capture-rates', text: 'Modo Energy: ERCOT battery revenue benchmark, November 2025', note: '' },
];

const scroller = (label: string, minWidth: number) => ({ minWidth, scrollAreaProps: { viewportProps: { tabIndex: 0, role: 'region', 'aria-label': label } } }) as const;

export default function Method() {
  const { nodes, index, go } = useApp();
  const meta = useMeta();
  const { run } = useSelectedRun();
  const m = run?.meta;
  const [anc, setAnc] = useState<AncillaryMeta>();
  const [notesOpen, setNotesOpen] = useState(false);
  useEffect(() => {
    let live = true;
    loadAncillary().then((d) => { if (live) setAnc(d.meta as AncillaryMeta | undefined); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const rows = m && index ? assumptionRows(m, index, anc) : [];
  const modo = index ? modoRows(index) : [];
  const last = index ? partialYears(index).at(-1) : undefined;
  // `#/learn/method?s=limits` (the old Limits page) scrolls to the Limits section. The page grows for a moment after it opens (the
  // technical notes and the V4 sections load), so the scroll is repeated a few times, and stops as soon as the visitor scrolls themselves.
  useEffect(() => {
    let timers: number[] = [];
    let touched = false;
    const stop = () => { touched = true; };
    const scroll = () => {
      const el = document.getElementById('limits');
      if (!el || touched) return;
      el.scrollIntoView({ behavior: 'auto', block: 'start' });
      el.focus({ preventScroll: true });
    };
    const to = () => {
      timers.forEach(window.clearTimeout);
      timers = [];
      touched = false;
      if (hashParam(window.location.hash, 's') !== 'limits') return;
      requestAnimationFrame(scroll);
      timers = [400, 1200, 2500].map((ms) => window.setTimeout(scroll, ms));
    };
    to();
    window.addEventListener('hashchange', to);
    for (const ev of ['wheel', 'touchstart', 'keydown']) window.addEventListener(ev, stop, { passive: true, once: true });
    return () => {
      timers.forEach(window.clearTimeout);
      window.removeEventListener('hashchange', to);
      for (const ev of ['wheel', 'touchstart', 'keydown']) window.removeEventListener(ev, stop);
    };
  }, []);
  const link = (label: string, page: Parameters<typeof go>[0]) => (
    <Anchor component="button" type="button" size="sm" onClick={() => go(page)}>{label}</Anchor>
  );

  return (
    <Stack gap="lg" maw={880}>
      <PageHeader title="Method">
        <Text size="lg" c="dimmed" maw={680} lh={1.5}>
          What the model does, what it assumes and what it leaves out (the limits are at the end). Every number on the site comes from this
          model on ERCOT public prices.
        </Text>
      </PageHeader>

      <Section title="What the model does">
        <Text size="sm">
          It models one battery, one day at a time. For each 15-minute interval, a linear program picks how much to charge and
          discharge to maximise revenue. Each day starts and ends at the same charge: empty in the precomputed runs, your choice in Battery.
        </Text>
      </Section>

      <Section title="Assumptions">
        <Stack gap={0} component="dl" m={0} style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
          {rows.map((r) => (
            <Flex key={r.label} direction={{ base: 'column', sm: 'row' }} gap={{ base: 2, sm: 'md' }} py={8} style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}>
              <Text component="dt" size="sm" fw={600} w={{ sm: 150 }} style={{ flexShrink: 0 }}>{r.label}</Text>
              <Text component="dd" size="sm" m={0}>{r.text}</Text>
            </Flex>
          ))}
        </Stack>
        {m && (
          <Text size="xs" c="dimmed">
            Selected run: {locFull(m.location)}, {yearLabel(m.year)}, {m.duration_h}h, {m.days_solved} days solved, {m.skipped_days.length} skipped.
          </Text>
        )}
      </Section>

      <Section title="Two strategies">
        <Text size="sm">
          <b>{TERMS.perfectForesight.label}</b> sees the whole day of real-time prices before it chooses. No operator can do that,
          so these results are an upper bound on energy arbitrage.
        </Text>
        <Text size="sm">
          <b>{TERMS.dayAheadPlan.label}</b> plans the day on day-ahead prices and is paid at real-time prices. It is closer to what
          an operator can do. Battery’s Plan vs perfect section compares the two.
        </Text>
      </Section>

      {V4 && <Suspense fallback={<Text size="sm" c="dimmed">Loading the stack and 4CP method…</Text>}><V4Method /></Suspense>}
      {V5 && <Suspense fallback={<Text size="sm" c="dimmed">Loading the storage method…</Text>}><V5Method /></Suspense>}

      <Section title="What-ifs and ranges">
        <Text size="sm">
          Battery can scale each day’s price spread or run your own prices. Each one re-runs past prices and sits beside the unchanged result: a what-if, never a forecast.
          Each {link('node report', 'report')} adds a range built from past months. The Technical notes give the exact rules.
        </Text>
      </Section>

      <Section title="What it leaves out">
        <List size="sm" spacing={4}>
          <List.Item>Forecast error beyond the day-ahead plan.</List.Item>
          <List.Item>Ancillary services in the base results. The revenue stack on {link('Battery, Run', 'studio')} adds them.</List.Item>
          <List.Item>Transmission and interconnection costs.</List.Item>
          <List.Item>Capacity fade in the backtest. Degradation is a flat cost per MWh discharged.</List.Item>
          <List.Item>Market impact. The battery is a price taker.</List.Item>
        </List>
      </Section>

      <Section title="Checked against real fleet revenue">
        <Text size="sm">Modo Energy measures what real batteries earned from all sources. A perfect-foresight, energy-only result sits above its arbitrage share.</Text>
        <Table.ScrollContainer {...scroller('Model against Modo fleet table, scrolls sideways when it does not fit', 560)}>
          <Table verticalSpacing={6} fz="sm" withTableBorder withColumnBorders>
            <Table.Thead><Table.Tr><Table.Th>Year</Table.Th><Table.Th>Real fleet average (Modo)</Table.Th><Table.Th>This model, 2h hubs</Table.Th><Table.Th>Check</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>
              {modo.map((r) => (
                <Table.Tr key={r.year}><Table.Td fw={600}>{r.year}</Table.Td><Table.Td>{r.real}</Table.Td><Table.Td>{r.ours}</Table.Td><Table.Td>{r.check}</Table.Td></Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        <List size="sm" spacing={4} styles={{ itemWrapper: { display: 'inline' } }}>
          {MODO_LINKS.map((l) => (
            <List.Item key={l.href}><Anchor href={l.href} target="_blank" rel="noreferrer">{l.text}</Anchor>{l.note}</List.Item>
          ))}
        </List>
      </Section>

      <Section title="Locations and data">
        <Text size="sm">
          {nodes ? locationSentences(nodes, HUBS.length).join(' ') : ''}{' '}
          Battery, Day and Market also run any node with prices on file. {link('Nodes', 'atlas')} maps every node.
        </Text>
      </Section>

      <Paper withBorder p={{ base: 'md', sm: 'lg' }} component="details" onToggle={(e: React.SyntheticEvent<HTMLDetailsElement>) => setNotesOpen(e.currentTarget.open)}>
        <summary style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 20, fontWeight: 600, letterSpacing: '-0.014em' }}>Technical notes<span aria-hidden="true">{notesOpen ? '−' : '+'}</span></summary>
        <Stack gap="lg" mt="sm">
          <Sub title="Node reports">
            <Text size="sm">Every resource node, hub and load zone is run from January 2022 to {meta?.through.nodeRuns ? fmtDate(meta.through.nodeRuns) : 'the latest day with prices'}, at 1, 2 and 4 hours, with both strategies. Prices are ERCOT’s public real-time (NP6-905-CD) and day-ahead (NP4-190-CD) settlement point prices, refreshed once a month.</Text>
            <List size="sm" spacing={4}>
                  <List.Item><b>Complete month.</b> A month counts once at least {pct(COMPLETE_SHARE)} of its days were solved; other months are left blank.</List.Item>
                  <List.Item><b>{V7_TERMS.premium_over_hub.term}.</b> The node’s perfect-foresight revenue minus its hub’s, for the same month and battery length.</List.Item>
                  <List.Item><b>{V7_TERMS.percentile.term}.</b> {V7_TERMS.percentile.definition}</List.Item>
                  <List.Item><b>Range.</b> {num(DRAWS)} years rebuilt by {V7_TERMS.month_block_resampling.term.toLowerCase()}: each calendar month is drawn from a random past year with that month complete. A node needs at least {MIN_MULTI_MONTHS} calendar months with two or more years on file; otherwise its report says there is not enough history. The draws use a fixed seed, so the same data always gives the same range.</List.Item>
                  <List.Item><b>{V7_TERMS.p_values.term}.</b> {V7_TERMS.p_values.definition}</List.Item>
                  <List.Item><b>More batteries nearby.</b> Reruns every year of the node with each day’s price spread cut by 10%, 20% or 30%, then rebuilds the range. A what-if, not a forecast of how much spreads will fall.</List.Item>
                  <List.Item><b>Batteries within 50 miles.</b> Operating and planned units from EIA-860M, and storage projects in ERCOT’s interconnection queue (GIS report). A queue project with no coordinates sits at its county’s centre. The radius is a screening choice, not a market rule.</List.Item>
            </List>
          </Sub>

          <Sub title="Fleet scorecard">
            <Text size="sm">Fleet estimates what each operating ERCOT battery earned, month by month from December 2025, from ERCOT’s public 60-day disclosure: SCED battery data (NP3-965-ER), day-ahead battery awards (NP3-966-ER), real-time settlement point prices (NP6-905-CD) and real-time ancillary clearing prices (NP6-331-CD). ERCOT posts a day 60 days after it, so the newest month is about two months old. It is an estimate from public data, not a settlement statement.</Text>
            <List size="sm" spacing={4}>
              <List.Item><b>Energy.</b> Day-ahead award × day-ahead price, plus (metered output − day-ahead award) × real-time price for each 15-minute interval. SCED runs (about every 5 minutes) are held until the next run, at most 10 minutes, and averaged to the interval.</List.Item>
              <List.Item><b>Ancillary services.</b> Day-ahead award × day-ahead clearing price, plus (real-time award − day-ahead award) × real-time clearing price per 15 minutes, for Regulation Up and Down, RRS, ECRS and Non-Spin. This is the resource part of ERCOT’s real-time AS imbalance settlement after RTC+B. QSE-level self-arranged AS and AS trades are not public and are left out.</List.Item>
              <List.Item><b>Days counted.</b> A day counts for a battery when the disclosure covers it (at least 250 of 288 SCED runs and 23 day-ahead hours) and the battery could run. Ten operating days are missing from ERCOT’s public archive (six in March 2026). $/kW-month figures are scaled to the whole month from the days counted; the dollar totals are not.</List.Item>
              <List.Item><b>Size and length.</b> MW is what settles (the larger of the high sustained limit and the metered peak). Length is EIA’s MWh over MW when it fits the metered state of charge, else peak state of charge over MW (a lower bound), else 2 hours, kept within 0.5 to 8 hours.</List.Item>
              <List.Item><b>Node opportunity and energy capture.</b> Opportunity is perfect-foresight energy revenue at the battery’s own node on real-time prices, same length, 85% round trip, no wear, each day starting and ending empty, over the same days. Energy capture is the battery’s estimated energy revenue over that; ancillary services are never inside it. Above 100% usually means a part month or a node mismatch.</List.Item>
              <List.Item><b>Rank.</b> By estimated $/kW-month among batteries with at least half the fleet’s best-covered days (and at least 7). The rest are shown unranked and left out of the medians.</List.Item>
              <List.Item><b>Names and owners.</b> ERCOT resources are matched to EIA-860M units by name and size, with hand fixes. About half the fleet by count has no confident match and shows its ERCOT name.</List.Item>
              <List.Item><b>Check.</b> One battery-month (Connolly, September 2026) recomputed from the raw files with separate code agrees within 0.2%. The MW-weighted fleet figure runs 77% to 93% of Modo Energy’s public monthly ERCOT battery average, with the same month-to-month shape; Modo includes settlement items the disclosure does not show. Nothing was tuned to close the gap.</List.Item>
              <List.Item><b>Left out.</b> Tolls, hedges and bilateral deals, uplift and fees, energy delivered when ancillary services were deployed, and other settlement adjustments.</List.Item>
            </List>
          </Sub>

          <Sub title="Weekly numbers: watchlist and the Monday email">
            <Text size="sm">Every Monday the site adds a digest of the week just ended (Monday to Sunday, Central time) for every node, hub and zone in the price files. The watchlist page, the “This week” card on Home, the Atom feed and the Monday email all read the same file, so their numbers agree.</Text>
            <List size="sm" spacing={4}>
              <List.Item><b>Spread.</b> The mean daily 2-hour spread (mean of the 8 highest 15-minute real-time prices of a day minus the mean of the 8 lowest) over the week, against the 28 days before it. A mean, so one or two spike days can drive a big move; the report shows the whole range.</List.Item>
              <List.Item><b>Month to date.</b> Perfect-foresight 2-hour revenue per kW (the site’s run settings: 85% round trip, $10/MWh wear, each day starting empty) from the 1st of the month to the end of the week, against the same calendar days a year earlier.</List.Item>
              <List.Item><b>30-day rank.</b> The share of resource nodes this one beat on 30-day 2-hour revenue, with the change against the 30 days before. Hubs and load zones are not ranked.</List.Item>
              <List.Item><b>Batteries added nearby.</b> Batteries within 50 miles that were not in the previous digest’s copy of the battery list (EIA-860M and the ERCOT interconnection queue).</List.Item>
              <List.Item><b>Batteries you watch.</b> The newest month of the Fleet scorecard above, about two months old because of ERCOT’s 60-day disclosure.</List.Item>
              <List.Item><b>Email.</b> Sent by Buttondown, which keeps the address list; the site stores no addresses. Each email has an unsubscribe link. A summary of past prices, not a forecast.</List.Item>
            </List>
          </Sub>

          <Sub title="Deal: tolls and debt">
            <Text size="sm">Deal reads a toll offer and a loan against the node's range from resampled past years. Every finance convention it starts with (haircut, coverage ratios, tenor, base rate and margins, tax credit, discount rate, toll term) is listed on the page with its source and date, or the word “assumption”. They are conventions advisers publish, not a quote from any lender.</Text>
            <List size="sm" spacing={4}>
              <List.Item><b>Merchant cases.</b> P90 (downside), P50 and P10 (upside) of year one come from the same resampled years, seed and day-ahead plan strategy as the node report, so the two pages agree. Each later year takes off the yearly revenue decline and capacity fade. “My numbers” replaces all three with one figure.</List.Item>
              <List.Item><b>Beat share.</b> The share of the resampled years whose total is greater than twelve months of the toll. It is a share of rearranged past years, not a probability.</List.Item>
              <List.Item><b>Debt.</b> For each case, the largest level yearly payment that every year of the tenor covers at the required coverage, where cash for debt is revenue less fixed O&amp;M, repaid over the tenor at base rate plus margin. Tolled: the toll at the tolled coverage, then merchant P90 at the P90 coverage after the toll ends. Merchant: the smaller of P50 after the lender haircut at the P50 coverage and P90 at the P90 coverage, unless you pick one test.</List.Item>
              <List.Item><b>Returns.</b> Equity puts in the cost after the tax credit less the debt, then receives revenue less O&amp;M, augmentation and debt payments. IRR and NPV are before income tax; depreciation and tax equity are not modelled. The tolled case earns merchant P50 after its toll ends.</List.Item>
              <List.Item><b>Break-even toll.</b> The toll at which tolled equity NPV, with its own loan, equals merchant P50 equity NPV, found by bisection to the cent.</List.Item>
            </List>
          </Sub>

          <Sub title="Energy plus ancillary services">
            <Text size="sm">The energy plus ancillary revenue stack (Battery, Run, and Fleet asset pages) co-optimizes energy with Regulation Up, Regulation Down, Responsive Reserve (RRS), ECRS and Non-Spin. The existing KPI tiles and other charts remain energy-only. Both strategies in the stack use exactly the same covered days and energy price series; missing ancillary prices exclude a day rather than becoming zero revenue.</Text>
            <Text size="sm">The stack uses as-posted real-time energy prices from ERCOT public API NP6-905-CD for hubs and nodes. Its baseline is re-solved on those prices; the original hub charts use corrected annual archives and may differ. {anc ? `Before ${rtcLabel(anc)}` : 'Before RTC+B'}, the model uses hourly day-ahead capacity clearing prices from ERCOT NP4-188-CD. Awards are fixed within each physical UTC hour, including repeated DST hours. {anc ? `From ${rtcLabel(anc)}` : 'After RTC+B'} it uses the settled 15-minute real-time capacity prices in NP6-796-ER. Post-RTC+B results represent an all-real-time capacity position, with no day-ahead AS award or imbalance settlement added. The pre-RTC combination of real-time energy foresight and day-ahead capacity foresight is a screening scenario, not an executable bidding strategy.</Text>
            {anc && (
              <Table.ScrollContainer {...scroller('Reserve backing table, scrolls sideways when it does not fit', 480)}>
                <Table withTableBorder>
                  <Table.Thead><Table.Tr><Table.Th>Reserve backing (hours)</Table.Th><Table.Th>Before RTC+B</Table.Th><Table.Th>From {rtcLabel(anc)}</Table.Th></Table.Tr></Table.Thead>
                  <Table.Tbody>{reserveRows(anc).map(([p, b, a]) => <Table.Tr key={p}><Table.Td>{p}</Table.Td><Table.Td>{b}</Table.Td><Table.Td>{a}</Table.Td></Table.Tr>)}</Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            )}
            <Text size="sm">These are explicit, configurable screening parameters. Full-hour pre-RTC Regulation/RRS backing is conservative relative to the remaining-operating-hour SOC rule. Post-RTC Regulation/RRS durations and ECRS follow <Anchor href="https://www.ercot.com/mktrules/issues/NPRR1282" target="_blank" rel="noreferrer">NPRR1282</Anchor>; earlier ECRS and Non-Spin follow <Anchor href="https://www.ercot.com/mktrules/issues/NPRR1096" target="_blank" rel="noreferrer">NPRR1096</Anchor>. RRS is represented as sustained reserve, not a separate Fast Frequency Response product.</Text>
            <Text size="sm">All five awards share the inverter with scheduled charging/discharging. Upward reserves share stored energy, and Regulation Down requires empty charging headroom; both interval boundaries must satisfy these constraints, with efficiency included. This conservative capacity split does not credit reserves supplied by interrupting charging. Daily state of charge still begins and ends empty. {anc ? solverSentence(anc) : ''} Achieved gaps and time limits are recorded in the result file. Early cached runs used a longer 10-second limit. Numerical solver ranges are shown for time-limited results, separately from unmodeled operating risk. The original energy-only fallback retains its 10-second limit and 0.01% target. A time-limited feasible schedule is not a proven optimum. If a known feasible energy-only schedule earns more, it is used with zero AS awards and the original dual bound is retained.</Text>
            <Alert color="yellow" title="Capacity screening, not realized earnings">No ancillary deployment trajectory, deployment energy cash flow, mileage, performance penalties, outages, qualification or market-depth constraints are simulated. A large battery could not necessarily sell these modeled awards at historical clearing prices. AS prices are system-wide, but allocation and earnings can vary by location because energy has an opportunity cost. The parameter max_as_share allows a capacity-exposure sensitivity; the committed base case allows up to {pct(anc?.max_as_share ?? 1)} of rated power. Energy revenue is net of the selected discharge degradation charge; AS deployment degradation is omitted.</Alert>
            <Text size="sm">The RTC+B stack uses paired calendar days{anc && last ? ` in ${shortDate(anc.rtc_date)} to ${shortDate(last.hubs)} windows` : ''}, reports actual $/kW for each window, and never labels a partial period as a full year. The price basis and reserve rules also change between windows, so this is descriptive rather than a causal estimate of RTC+B. The date RTC+B went live is marked on the node report, Fleet and Track record charts. No calibration was applied to force agreement with <Anchor href={MODO_LINKS[0].href} target="_blank" rel="noreferrer">Modo’s February 2026 estimate</Anchor>.</Text>
          </Sub>

          <Sub title="RTC+B">
            <Text size="sm">
              ERCOT’s real-time co-optimization plus batteries (RTC+B) went live on {anc ? rtcLabel(anc) : 'Dec 5, 2025'}, so the 2026 results come after it.
              Arbitrage revenue fell again in 2026 against the same window of 2025, and it had already fallen in 2025, before RTC+B.
            </Text>
            <Text size="sm">
              <b>This model cannot separate RTC+B from the continuing build-out of batteries, which flattens price spreads.</b> It also leaves out ancillary
              services, where RTC+B changes battery revenue most directly. Read the 2026 numbers as “revenue fell again,” not “RTC+B caused it.”
            </Text>
          </Sub>

          <Sub title="Cycles and custom runs">
            <Text size="sm">Cycles are MWh discharged divided by MWh of energy capacity, summed over the year. Also left out: state-of-charge limits from market rules, and revenue from capacity or other programs.</Text>
            <Text size="sm">
              Battery solves the same daily model in your browser (HiGHS{anc?.software?.highspy ? ` ${anc.software.highspy}` : ''} compiled to WebAssembly, the version the Python pipeline uses), including the MILP re-solve, on published price files: the {HUBS.length + (nodes?.nodes.length ?? 0)} detailed locations, plus every resource node, hub and load zone in the node price files. A parity test holds it within 0.5% of the Python results. A range shorter than a calendar year is scaled to 365 days and labeled <Badge size="sm" variant="dot" color="yellow">Annualized</Badge>. Energy arbitrage only.
            </Text>
            <Text size="sm">
              The year is split into calendar months and solved on a pool of background workers (one fewer than your processor’s cores, at most six), so charts fill in as months finish. The months are joined with the same summary code as a single run, and a test holds the two equal. Results stay in memory while the page is open, so moving a slider back is instant. Precomputed runs still load at once when the inputs match one.
            </Text>
          </Sub>

          <Sub title="What-ifs, your prices and the range">
            <Text size="sm">
              <b>Daily price spreads.</b> For each local day every price becomes the day’s mean plus the chosen scale times its distance from that mean.
              Real-time and day-ahead prices are each scaled around their own mean. At 100% the run is exactly the base run. Day replay applies the spread scale too.
            </Text>
            <Text size="sm">
              <b>Your own prices.</b> One CSV of hourly or 15-minute prices for one year, starting January 1 at 00:00 Central. Hourly prices are held
              flat across each hour, and the day-ahead series is the hourly mean of the upload. The file stays in your browser tab and is not put in the address.
            </Text>
            <Text size="sm">
              <b>Capacity fade.</b> Deal shrinks revenue by a fixed share each year, as a simplification.
            </Text>
          </Sub>

          <Sub title="Context layers">
            <Text size="sm">
              The Nodes battery layers (operating and planned storage) and Battery’s charging pattern (solar and wind share) show public data beside the results.
              They come from EIA-860M and ERCOT’s Fuel Mix Report; none of it enters the optimizer.
              The wording describes what moved together and never says one caused the other.
              Planned projects may never be built.
            </Text>
          </Sub>

          <Sub title="Constraints and congestion">
            <Text size="sm">
              Market, Constraints and the report section “What drives this premium” use ERCOT’s real-time binding constraints (NP6-86-CD; a constraint binds
              when dispatch gives it a shadow price above zero) and day-ahead shadow prices (NP4-191-CD). A node’s basis is its real-time price minus its
              hub’s. For each constraint the lift is the average basis while it binds minus the average otherwise; lift times the share of intervals it binds
              is the $/MWh of average basis associated with it. Constraints under {CONGESTION_MIN_HOURS} binding hours a year are left out, and a node keeps its top {CONGESTION_ROWS}.
            </Text>
            <Text size="sm">
              Each association is worked out again without {FEW_HOURS_CUT}. When that keeps less than {pct(FEW_HOURS.keep)} of it, the report says most of it
              comes from a few extreme hours. “Worth most to relieve” adds up a constraint’s shadow price over every hour it bound: what one more megawatt of
              room was worth that year. Public data has no shift factors for every node, so these are associations, never proof that a constraint causes a
              premium.
            </Text>
            <Text size="sm">
              Planned projects come from ERCOT’s Transmission Project and Information Tracking report. A project is matched when it names a station of the
              constraint’s line. For a line no project names, a project in the same county at the same or higher voltage is listed as a lead. Interfaces such as WESTEX list no lines in the
              data, so no project is matched to them. In-service dates are the owners’ and they move; a date that has passed without ERCOT confirming the
              project is marked. ERCOT’s archive lacks some hourly constraint files, mostly in 2022 and 2023; those hours count as not binding.
            </Text>
          </Sub>

          <Sub title="Track record: next month’s range">
            <Text size="sm">
              Market, Track record is the one place the site looks ahead. Before each month begins it publishes, for each of the five hubs, a range of
              what a 1, 2 or 4-hour battery could earn in that month, with perfect foresight and with the day-ahead plan. It is built from past years
              only: there is no price model and no fleet growth.
            </Text>
            <List size="sm" spacing={4}>
              <List.Item><b>Range.</b> The hub’s daily revenue in the same month, plus 15 days either side, in every earlier year on file (2022 on). {num(TRACK_DRAWS)} synthetic months are built from random 7-day blocks of those days (the last block cut to fit), seeded by the month. P90 (downside) is the 10th percentile, P50 the median, P10 (upside) the 90th percentile. Each day is solved on its own, starting empty, so no later price can enter.</List.Item>
              <List.Item><b>Publication.</b> The month’s file goes onto the public data branch before the month begins and is never changed; its commit history, linked on the page, is the proof. Rebuilt from the same files it comes out byte for byte the same.</List.Item>
              <List.Item><b>Score.</b> Once the month is over and at least 90% of its days have solved: what the battery earned, whether that landed inside P90 to P10, below P90 or above P10, and the pinball loss of each value. P90 to P10 should hold about {pct(TARGET_HIT_RATE)} of results.</List.Item>
              <List.Item><b>Backtest.</b> The same method rebuilt for each month of 2025 and 2026 from days before that month only, and labelled as not published in advance. Hub revenue in 2026 was about a fifth of its 2023 level, and ranges drawn from all past years sat too high: in the backtest the misses fell below P90 and none rose above P10. The page shows the figure and prints a warning beside next month’s range while the record says so. The method was not tuned to the backtest; a changed method would publish under a new file name for a later month, and published months stay as they are.</List.Item>
            </List>
          </Sub>

          <Sub title="Locations and data">
            <Text size="sm">
              Nodes whose prices correlate strongly with an earlier pick were skipped. “Hub near the node” is the hub of the node’s settlement load zone.
            </Text>
            {nodes && (
              <Table.ScrollContainer {...scroller('Node comparison table, scrolls sideways when it does not fit', 560)}>
                <Table verticalSpacing={4} fz="sm" withTableBorder>
                  <Table.Thead><Table.Tr><Table.Th>Node</Table.Th><Table.Th>Group</Table.Th><Table.Th ta="right">Price std ({nodes.sample_month}, $/MWh)</Table.Th><Table.Th>Load zone</Table.Th><Table.Th>Hub</Table.Th></Table.Tr></Table.Thead>
                  <Table.Tbody>
                    {nodes.nodes.map((n) => (
                      <Table.Tr key={n.location}>
                        <Table.Td>{locFull(n.location)}</Table.Td><Table.Td>{n.group === 'high' ? 'high volatility' : 'typical'}</Table.Td>
                        <Table.Td ta="right" style={{ fontVariantNumeric: 'tabular-nums' }}>{n.std.toFixed(1)}</Table.Td>
                        <Table.Td>{zoneFull(n.load_zone)}</Table.Td><Table.Td>{locFull(n.nearest_hub)}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            )}
            <Text size="sm">
              Node prices come from the ERCOT public API report NP6-905-CD, which holds prices as first posted. Hub prices come from the annual archive,
              which includes later corrections. At hubs the difference is small, but a corrected spike at a node could move that node’s result much more.
              The high-volatility nodes were selected using {nodes ? nodes.sample_month.slice(0, 4) : ''} data, so their results for that year are flattered by selection.
            </Text>
            <Text size="sm">
              A <b>data-quality note</b> appears on any run where a single day dominates the result (for example {locFull('RHESS2_ESS1')} in 2025).
            </Text>
          </Sub>

          <Text size="xs" c="dimmed">
            Open-source building blocks: React, Mantine, Apache ECharts, gridstatus (data access), PuLP and HiGHS (optimizer).
          </Text>
        </Stack>
      </Paper>

      <Limits />
    </Stack>
  );
}
