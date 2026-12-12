import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../state';
import { loadLocations, loadNodes, loadTexas } from '../data/loader';
import { loadAtlasFile, loadAtlasFiles, homeFile } from '../v7/nodes/runFiles';
import { latestYear } from '../v7/config/latestYear';
import { TopNodes } from '../v7/home/TopNodes';
import { pct, usd } from '../data/format';
import { locName } from '../data/site';
import {
  METRICS, TIER_LABEL, buildHome, heroComparison, hubPoint, mapDots, metricValue, outlinePath, project, yearSpan,
  type HomeModel, type HubRow, type Metric, type Tier,
} from '../data/home';
import type { LocationsFile, NodesFile, TexasGeo } from '../data/types';
import { HomeMap, type Marker } from '../components/home/HomeMap';
import classes from './Home.module.css';
import { PER_KW_PER_YEAR, TERMS } from '../copy/terms';
import { HeroSearch } from '../v6/home/HeroSearch';
import { BookBand } from '../v6/home/BookBand';
import { figureLinks } from '../v6/home/model';
import v6 from '../v6/home/Home6.module.css';

const zoneName = (lz: string | null) => (lz ? lz.replace(/^LZ_/, '').toLowerCase().replace(/^./, (c) => c.toUpperCase()) : null);

/** Value of a metric for display: dollars for revenue, a percentage for the two shares. */
const fmtMetric = (m: Metric, v: number | null | undefined) => (m === 'rev' ? usd(v, 1) : pct(v));

interface Chip {
  n: number;
  name: string;
  value: string;
  sub: string;
  /** How the place is drawn on the map: "hub, schematic" or "location under review". Shown in the chip, not over the dots. */
  note: string | null;
}

/** The three numbered places: the West and Houston hubs (detailed runs) and the rank-1 node (all-node run). */
function chipsFor(m: HomeModel, metric: Metric): Chip[] {
  const hub = (n: number, h: HubRow | null, name: string): Chip | null => h && ({
    n, name,
    value: metric === 'rev' ? usd(h.pf, 1) : pct(metric === 'capture' ? h.kept : h.top10),
    sub: metric === 'rev' ? 'perfect foresight' : metric === 'capture' ? 'kept by day-ahead' : 'from the 10 best days',
    note: 'hub, schematic',
  });
  const b = m.best;
  const node: Chip | null = b && {
    n: 3,
    name: `${b.node.code}${zoneName(b.node.lz) ? `, ${zoneName(b.node.lz)}` : ''}`,
    value: fmtMetric(metric, metricValue(b.node, metric)),
    sub: metric === 'rev' && b.ratio != null ? `${b.ratio.toFixed(1)}x its hub` : TERMS.node.label.toLowerCase(),
    note: b.underReview ? 'location under review' : null,
  };
  return [hub(1, m.west, 'West hub'), hub(2, m.houston, 'Houston hub'), node].filter((c): c is Chip => !!c);
}

function markersFor(m: HomeModel, locs: LocationsFile, chips: Chip[]): Marker[] {
  const out: Marker[] = [];
  for (const [n, code] of [[1, 'HB_WEST'], [2, 'HB_HOUSTON']] as const) {
    const p = hubPoint(locs, code);
    const c = chips.find((x) => x.n === n);
    if (p && c) {
      out.push({
        n, x: p.x, y: p.y,
        tip: `${locName(code)} (${code}), hub, schematic: drawn at ${p.city}. A hub is a price average over many buses, so it has no single location.`,
      });
    }
  }
  const b = m.best;
  const c = chips.find((x) => x.n === 3);
  if (b && c && b.node.lat != null && b.node.lon != null) {
    const [x, y] = project(b.node.lon, b.node.lat);
    out.push({
      n: 3, x, y,
      tip: `${b.node.code}, rank 1 of ${m.nNodes} nodes${b.underReview ? '. Location under review: geocoded by hand, not yet confirmed' : ''}.`,
    });
  }
  return out;
}

/** The all-node file of the latest year at 2 hours (the year to date once /data/runs has it), else the built-in one. One file, never the others. */
async function loadLatestNodes(): Promise<{ nodes: NodesFile; years: [number, number] | null }> {
  try {
    const files = await loadAtlasFiles();
    const f = homeFile(files);
    const ys = files.map((x) => x.year);
    if (f) return { nodes: await loadAtlasFile(f), years: ys.length ? [Math.min(...ys), Math.max(...ys)] : null };
  } catch { /* fall through to the file the site always had */ }
  return { nodes: await loadNodes(), years: null };
}

/** What the page needs beyond the results index, which the app already holds. */
function useHomeData() {
  const [data, setData] = useState<{ nodes: NodesFile; years: [number, number] | null; locs: LocationsFile; geo: TexasGeo } | { error: string } | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([loadLatestNodes(), loadLocations(), loadTexas()])
      .then(([{ nodes, years }, locs, geo]) => live && setData({ nodes, years, locs, geo }))
      .catch((e) => live && setData({ error: String(e) }));
    return () => { live = false; };
  }, []);
  return data;
}

export default function Home() {
  const { index } = useApp();
  const data = useHomeData();
  if (data && 'error' in data) return <p className={classes.lede}>Could not load the results for this page: {data.error}</p>;
  if (!index || !data) return <div className={classes.loading} aria-busy="true">Loading results…</div>;
  return <HomeView index={index} nodes={data.nodes} years={data.years} locs={data.locs} geo={data.geo} />;
}

export function HomeView({ index, nodes, years: runYears = null, locs, geo }: {
  index: Parameters<typeof buildHome>[0];
  nodes: NodesFile;
  /** First and last year with an all-node run (2022 to 2026 with /data/runs); else the years of the detailed hub runs. */
  years?: [number, number] | null;
  locs: LocationsFile;
  geo: TexasGeo;
}) {
  const m = useMemo(() => buildHome(index, nodes), [index, nodes]);
  const outline = useMemo(() => outlinePath(geo), [geo]);
  const [metric, setMetric] = useState<Metric>('rev');
  const [marker, setMarker] = useState(3);
  const dots = useMemo(() => mapDots(nodes.nodes, metric), [nodes, metric]);
  const chips = chipsFor(m, metric);
  const markers = markersFor(m, locs, chips);
  const cmp = heroComparison(m);
  const years = runYears ?? yearSpan(index);
  const mInfo = METRICS.find((x) => x.id === metric)!;
  const durH = `${m.durationH}-hour`;
  const top10 = [...dots].reverse().slice(0, 10);
  const links = useMemo(() => figureLinks(m, index), [m, index]);
  const tiers = (['low', 'mid', 'top'] as Tier[]);

  return (
    <div className={classes.page}>
      {/* ------------------------------------------------ hero */}
      <section className={classes.hero} aria-labelledby="home-title">
        <div className={classes.heroText} data-tour="hero">
          <p className={classes.eyebrow} data-testid="hero-eyebrow">
            ERCOT prices · {m.nNodes + m.hubs.length} locations{years && <> · {years[0]}–{years[1]}</>}
          </p>
          <h1 id="home-title" className={classes.h1}>Where in Texas does a battery earn the most?</h1>
          <p className={classes.lede} data-testid="hero-sub">
            Chargeline replays real ERCOT prices through a grid battery at every trading hub and {m.nNodes} nodes.
            {cmp && (
              <> {m.year === latestYear() ? `So far in ${m.year}` : `In ${m.year}`}, a battery at the {locName(cmp.top)} out-earned the {locName(cmp.bottom)} by {cmp.pct}%
                {m.best?.ratio != null ? <>, and the best node earned {m.best.ratio.toFixed(1)}× its hub.</> : <>.</>}
              </>
            )}
          </p>
          <HeroSearch />
          <div className={classes.ctas}>
            <a className={classes.primary} href="#/nodes">Explore nodes</a>
            <a className={classes.secondary} href="#/battery">Run your own battery</a>
          </div>
        </div>

        <div className={classes.mapCol}>
          <HomeMap
            outline={outline} dots={dots} metric={metric} markers={markers} selected={marker} onSelect={setMarker}
            label={`Map of Texas with ${m.nPlaced} of ${m.nNodes} resource nodes placed, sized and shaded by ${mInfo.label.toLowerCase()}. The list under the map gives the same nodes as text.`}
          />
          <div className={classes.glass}>
            <div className={classes.glassHead}>
              <h2 className={classes.glassTitle}>{mInfo.label} by node</h2>
              <span className={classes.meta}>{m.year} · {durH} battery · {metric === 'rev' ? TERMS.revenueUnit.label : 'share'}</span>
            </div>
            <p className={classes.look}>Bigger, brighter dots score higher on {mInfo.label.toLowerCase()}. Numbers match the places below.</p>
            <div className={classes.metrics} role="group" aria-label="Map metric">
              {METRICS.map((x) => (
                <button key={x.id} type="button" className={classes.metricBtn} aria-pressed={metric === x.id} title={x.long} onClick={() => setMetric(x.id)}>
                  {x.label}
                </button>
              ))}
            </div>
            <div className={classes.chips} role="group" aria-label="Numbered places on the map">
              {chips.map((c) => (
                <button key={c.n} type="button" className={classes.chip} aria-pressed={marker === c.n} onClick={() => setMarker(c.n)} data-testid={`chip-${c.n}`}>
                  <span className={classes.chipNum} aria-hidden="true">{c.n}</span>
                  <span className={classes.chipBody}>
                    <span className={classes.chipName}>{c.name}</span>
                    <span className={classes.chipValue}>{c.value}</span>
                    <span className={classes.chipSub}>{c.sub}</span>
                    {c.note && <span className={classes.chipNote}>{c.note}</span>}
                  </span>
                </button>
              ))}
            </div>
            <ul className={classes.legend} aria-label="Dot colour">
              {tiers.map((t) => <li key={t}><span className={classes.swatch} data-tier={t} data-metric={metric} aria-hidden="true" />{TIER_LABEL[t]}</li>)}
              {dots.some((d) => d.county) && <li><span className={classes.ringSwatch} aria-hidden="true" />County-level placement</li>}
            </ul>
            <p className={classes.small}>
              {m.nPlaced} of {m.nNodes} nodes have coordinates and are drawn; the other {m.nUnplaced} are counted in the <a href="#/nodes">Nodes map</a>,
              not dropped. Hub markers are schematic, at a representative city. Hub chips use the detailed hub runs; the dots and node 3 use
              the all-node run.
            </p>
            <details className={classes.listAlt}>
              <summary>10 best placed nodes by {mInfo.label.toLowerCase()}, as a list</summary>
              <ol>
                {top10.map((d) => <li key={d.code}><span className={classes.mono}>{d.code}</span> {fmtMetric(metric, d.value)}</li>)}
              </ol>
            </details>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ key numbers: each one opens the tool that reproduces it */}
      <section className={classes.band} aria-label="Key numbers">
        <div className={classes.keys}>
          {m.west && m.houston && (
            <a className={`${classes.key} ${v6.keyLink}`} href={links.west ?? '#/battery'} data-testid="key-west-link">
              <p className={classes.big} data-tone="amber" data-testid="key-west">{usd(m.west.pf, 1)}</p>
              <p className={classes.keyText}>{PER_KW_PER_YEAR} at the West hub, against {usd(m.houston.pf, 1)} at Houston</p>
              <p className={classes.meta}>{m.year} · {durH} battery · perfect foresight</p>
              <span className={v6.keyOpen}>Compare them in Battery <span aria-hidden="true">→</span></span>
            </a>
          )}
          {m.houston?.kept != null && (
            <a className={`${classes.key} ${v6.keyLink}`} href={links.kept ?? '#/battery'} data-testid="key-kept-link">
              <p className={classes.big} data-testid="key-kept">{pct(m.houston.kept)}</p>
              <p className={classes.keyText}>of perfect-foresight revenue kept by the day-ahead plan at Houston</p>
              <p className={classes.meta}>{m.year} · {durH} battery</p>
              <span className={v6.keyOpen}>See plan against perfect <span aria-hidden="true">→</span></span>
            </a>
          )}
          {m.best?.ratio != null && (
            <a className={`${classes.key} ${v6.keyLink}`} href={links.best ?? '#/nodes'} data-testid="key-ratio-link">
              <p className={classes.big} data-testid="key-ratio">{m.best.ratio.toFixed(1)}x</p>
              <p className={classes.keyText}>what the best of {m.nNodes} nodes earned compared with its hub</p>
              <p className={classes.meta}>{m.best.node.code} · one node, a ceiling not an average · all-node run</p>
              <span className={v6.keyOpen}>Open its report <span aria-hidden="true">→</span></span>
            </a>
          )}
        </div>
        <div className={classes.keyFoot}>
          <p>
            {TERMS.perfectForesight.definition} It is an upper bound. {TERMS.dayAheadPlan.definition}
          </p>
          <a className={classes.textLink} href="#/learn">What each number means <span aria-hidden="true">→</span></a>
        </div>
      </section>

      {/* ------------------------------------------------ top nodes: every row opens a report */}
      <section className={classes.section} aria-label="Top nodes">
        <TopNodes fallback={nodes} />
      </section>

      {/* ------------------------------------------------ book a call */}
      <BookBand />
    </div>
  );
}
