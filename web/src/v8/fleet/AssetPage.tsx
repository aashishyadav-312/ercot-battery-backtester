// Fleet > Asset (`#/fleet/asset?id=...`): one battery's estimated monthly revenue against what its node offered, its capture and rank
// over time, and a calendar of its days. Data: fleet/assets/<ID>.json (and fleet/index.json) from the shared data. Every number is
// an estimate from ERCOT's public 60-day disclosure, and the page says so.
import { useEffect, useMemo, useState } from 'react';
import { Button, Skeleton } from '@mantine/core';
import { SITE } from '../../data/site';
import { num, usd } from '../../data/format';
import { buildHash } from '../../shell/route';
import { ChartCard } from '../../v6/ui/ChartCard';
import { useHashQuery } from '../../v6/scenario/useScenario';
import { latestYear } from '../../v7/config/latestYear';
import { useLive } from '../../v7/data/live';
import { reportHash } from '../../v7/nodes/links';
import { WatchButton } from '../../v9/watch/WatchButton';
import { AssetCalendar } from './AssetCalendar';
import { captureOption, monthlyCsv, monthlyOption, rankOption } from './assetCharts';
import { ID_RE, outputMonths, useAssetFile, useFleetIndex, type AssetFile } from './assetData';
import { assetDayHash, assetDuration, bestActualDays, coverageSummary, headline, identityNote, monthLabel, monthRows, movedText, replayDates, sentence } from './assetModel';
import classes from './Asset.module.css';

/** What the estimate leaves out. Shown on every Fleet screen (docs/PLAN_V8.md, "Revenue estimate"). */
export const NOT_INCLUDED = 'Not included: tolls, hedges and other bilateral deals, uplift and fees, ancillary-service deployment energy adjustments, and charging-cost settlement details beyond the formula on the Method page.';

export default function AssetPage() {
  const query = useHashQuery();
  const raw = new URLSearchParams(query).get('id');
  const id = raw && ID_RE.test(raw) ? raw : null;
  const file = useAssetFile(id);
  const index = useFleetIndex(!!id);
  // The number of batteries ranked in the latest month, for "rank 12 of 190".
  const latest = file.data?.months.at(-1)?.month ?? null;
  const fleet = useLive<{ ranked?: unknown; assets?: { rank?: unknown }[] }>(latest ? `fleet/${latest}.json` : null);
  // Ranked batteries only (the month file's `ranked`), not every row: 265 of Sep 2026's 280 rows are ranked.
  const of = typeof fleet.data?.ranked === 'number' ? fleet.data.ranked
    : Array.isArray(fleet.data?.assets) ? fleet.data!.assets!.filter((a) => typeof a?.rank === 'number').length : null;

  if (!id) {
    return (
      <div className={classes.empty} data-testid="asset-missing">
        <h1 className={classes.title}>Pick a battery</h1>
        <p>This page needs a battery in the address. Open one from the Fleet table.</p>
        <p><a href="#/fleet">Back to the Fleet</a></p>
      </div>
    );
  }
  if (file.status === 'loading' || file.status === 'idle') {
    return (
      <div className={classes.page} aria-busy="true" aria-label="Loading the battery" data-testid="asset-loading">
        <Skeleton height={20} width={200} /><Skeleton height={56} width="60%" /><Skeleton height={140} radius="lg" /><Skeleton height={300} radius="lg" />
      </div>
    );
  }
  if (file.status === 'missing' || !file.data) {
    return (
      <div className={classes.empty} data-testid="asset-missing">
        <h1 className={classes.title}>No page for {id} yet</h1>
        <p>Battery pages are built once a month for the batteries in ERCOT&apos;s 60-day disclosure. This one has no file on the site: its name may be mistyped, or it has not reported yet.</p>
        <p><a href="#/fleet">Back to the Fleet</a></p>
        <p className={classes.footnote}>The file fleet/assets/{id}.json is not on the site.</p>
      </div>
    );
  }
  return <Asset asset={file.data} months={index.data?.months ?? null} of={of} />;
}

function Asset({ asset, months, of }: { asset: AssetFile; months: string[] | null; of: number | null }) {
  const index = useMemo(() => (months ? { months } : null), [months]);
  const rows = useMemo(() => monthRows(asset), [asset]);
  const head = useMemo(() => headline(rows, of), [rows, of]);
  const outWindow = useMemo(() => outputMonths(index), [index]);
  const calendarMonthsList = useMemo(() => asset.months.map((m) => m.month), [asset]);
  const dates = useMemo(() => replayDates(asset, index), [asset, index]);
  const best = useMemo(() => bestActualDays(asset, dates, 1)[0], [asset, dates]);
  const dur = assetDuration(asset);
  const coverage = coverageSummary(rows);
  const [copied, setCopied] = useState('');
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(''), 4000);
    return () => clearTimeout(t);
  }, [copied]);
  const copyLink = () => {
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(window.location.href).then(() => setCopied('Link copied.'), () => setCopied('Could not copy. The address bar has the link.'));
    else setCopied('Could not copy. The address bar has the link.');
  };

  const meta = [
    asset.owner,
    asset.county ? `${asset.county} County` : null,
    `${num(asset.mw, asset.mw % 1 ? 1 : 0)} MW${asset.mwh ? ` / ${num(asset.mwh, asset.mwh % 1 ? 1 : 0)} MWh` : ''}${dur.assumed ? '' : ` (${num(dur.durationH, dur.durationH % 1 ? 2 : 0)} h)`}`,
    asset.online ? `Online ${monthLabel(asset.online)}` : null,
    identityNote(asset),
  ].filter(Boolean);
  const replayBest = best ? assetDayHash(asset, best.date) : null;
  const studio = asset.node ? buildHash('studio', { location: asset.node, duration: dur.durationH, year: latestYear(), deg: 0 }) : null;

  return (
    <div className={classes.page} data-testid="asset-page">
      <section className={classes.head} aria-label="Battery">
        <p className={classes.eyebrow}>Fleet · Battery</p>
        <h1 className={classes.title} data-testid="asset-title">{asset.name}</h1>
        <p className={classes.meta} data-testid="asset-meta">
          {meta.join(' · ')}
          {asset.node && <> · Node <a href={reportHash(asset.node, { durationH: [1, 2, 4].includes(dur.durationH) ? dur.durationH : null })} data-testid="asset-node">{asset.node}</a></>}
          {asset.name !== asset.id && <> · Resource {asset.id}</>}
        </p>
        <div className={classes.actions}>
          <WatchButton kind="asset" id={asset.id} />
          <Button component="a" variant="default" size="md" radius="xl" href="#/fleet">All batteries</Button>
          <Button variant="default" size="md" radius="xl" onClick={copyLink}>Copy link</Button>
          {replayBest && <Button component="a" variant="default" size="md" radius="xl" href={replayBest} data-testid="asset-best-day">Replay its best recent day</Button>}
          {studio && <Button component="a" variant="default" size="md" radius="xl" href={studio}>Run its node in Battery</Button>}
        </div>
        <p role="status" aria-live="polite" className={classes.footnote}>{copied}</p>
      </section>

      {head ? (
        <>
          <p className={classes.lede} data-testid="asset-lede">{sentence(asset, head)}</p>
          <section className={classes.tiles} aria-label={`${monthLabel(head.month)} at a glance`}>
            <div className={classes.tile} data-testid="asset-tile">
              <span className={classes.lab}>Estimated, {monthLabel(head.month)}</span>
              <span className={classes.tileValue} data-accent>{head.perKw === null ? '–' : usd(head.perKw, 2)}</span>
              <span className={classes.tileUnit}>per kW of battery, energy plus ancillary services</span>
            </div>
            <div className={classes.tile} data-testid="asset-tile">
              <span className={classes.lab}>Node offered</span>
              <span className={classes.tileValue}>{rows.at(-1)?.opportunity == null ? '–' : usd(rows.at(-1)!.opportunity, 2)}</span>
              <span className={classes.tileUnit}>per kW, energy only, perfect foresight, same length</span>
            </div>
            <div className={classes.tile} data-testid="asset-tile">
              <span className={classes.lab}>Energy capture</span>
              <span className={classes.tileValue}>{head.capture === null ? '–' : `${num(head.capture * 100, 0)}%`}</span>
              <span className={classes.tileUnit}>estimated energy revenue over what the node offered</span>
            </div>
            <div className={classes.tile} data-testid="asset-tile">
              <span className={classes.lab}>Rank</span>
              <span className={classes.tileValue}>{head.rank === null ? '–' : `#${num(head.rank)}`}{head.rank !== null && of ? <span className={classes.tileUnit}> of {num(of)}</span> : null}</span>
              <span className={classes.tileUnit}>{movedText(head.moved) ?? 'by estimated $/kW-month'}</span>
            </div>
          </section>
        </>
      ) : (
        <p className={classes.notice} data-testid="asset-nomonths">No month of this battery has been published yet.</p>
      )}

      {coverage && <p className={classes.notice} data-testid="asset-coverage">{coverage}</p>}

      {rows.length > 0 && (
        <>
          <ChartCard
            title="Estimated revenue by month"
            subtitle="Per kW of battery, in energy and ancillary services, against what its node offered an ideal battery of the same length."
            note="Estimates from ERCOT's public disclosure, not settlement statements. The dashed line is energy only, so compare it with the blue bars."
            option={monthlyOption(rows)}
            csv={() => monthlyCsv(rows)}
            height={320}
          />
          <div className={classes.twoCol}>
            <ChartCard title="Energy capture by month" subtitle="Estimated energy revenue as a share of what the node offered." option={captureOption(rows)} height={240} csv={() => rows.map((r) => ({ month: r.month, energy_capture: r.capture }))} />
            <ChartCard title="Rank by month" subtitle="Among the batteries in the Fleet, by estimated $/kW-month. 1 is best." option={rankOption(rows)} height={240} csv={() => rows.map((r) => ({ month: r.month, rank: r.rank }))} />
          </div>
        </>
      )}

      {calendarMonthsList.length > 0 && <AssetCalendar asset={asset} months={calendarMonthsList} window={outWindow} />}

      <p className={classes.footnote} data-testid="asset-caveat">
        Every figure here is an estimate from ERCOT&apos;s public 60-day disclosure, and the disclosure comes out 60 days after the day it describes. {NOT_INCLUDED}{' '}
        See <a href="#/learn/method">Method</a>. Wrong owner or size? <a href={`mailto:${SITE.email}?subject=${encodeURIComponent(`Chargeline fleet: wrong match for ${asset.id}`)}`}>Report a wrong match</a>.
      </p>
    </div>
  );
}
