import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Select } from '@mantine/core';
import { useApp } from '../state';
import { loadNodesFile, loadNodesManifest, loadTexas } from '../data/loader';
import { MONTHS, num, pct, usd } from '../data/format';
import {
  BUCKETS, TAIL_RATIO, TOP_N, geoNote, hubRevenue, outlinePath, percentileRows, placed, placement,
  ratioBuckets, ratioOf, strayStory, zoneShort, zonesOf,
} from '../data/atlas';
import type { NodeRec, NodesFile, Selection, TexasGeo } from '../data/types';
import type { StackFile } from '../v4/stack';
import { AtlasMap } from '../components/atlas/AtlasMap';
import { V4 } from '../config/features';
import { Info } from '../components/Info';
import classes from './Atlas.module.css';
import v6 from '../v6/atlas/Atlas6.module.css';
import { PER_KW_PER_YEAR, TERMS } from '../copy/terms';
import { useStackSet, type StackSet } from '../v4/useStack';
import { FixtureBanner } from '../v4/Parts';
import { PRODUCT_LABEL, asOf, isUpperBoundYear, withStackRevenue, yearTag } from '../v4/stack';
import { AS_UPPER_BOUND_NOTE } from '../v4/config';
import { atlasFiles, pickFile, yearPill, type AtlasFile } from '../v6/atlas/years';
import {
  availableMetrics, buildDots, fmtValue, metricDef, monthValue, rankBy, valueOf, yearScale, type AtlasMetric,
} from '../v6/atlas/metrics';
import { CompareTray, LayerSwitches, MetricMenu, MinRevenue, MonthPlay, YearPills } from '../v6/atlas/Controls';
import { batteryMarks, layerSource, layerTotals, NO_LAYERS, type LayerState } from '../v6/atlas/layers';
import { addPin, compareLink, nodeLink, pinsFromHash, priceYear, removePin, withCmp } from '../v6/atlas/links';
import { extraFor, NO_CONTEXT, type Context, type Extra } from '../v6/atlas/screener';
import { Screener } from '../v6/atlas/Screener';
import { useBatteries, useGeoContext, usePriceYears, useStats } from '../v6/atlas/useAtlasSources';
import type { NodeStats } from '../v6/atlas/stats';
import type { BatteriesFile } from '../v5/nearby';
import type { CompareEntry } from '../v6/scenario/scenario';

// V4 map context and place search: a separate chunk, fetched only when the flag is on.
const AtlasSite = lazy(() => import('../v4/map/AtlasSite'));

const fmtRatio = (r: number | null) => (r == null ? '–' : `${r.toFixed(2)}x`);

/** The file list, the chosen all-node file and the Texas outline. A year or duration pick loads the other file; the old one stays on screen until it arrives. */
function useAtlasData(sel: Selection) {
  const [files, setFiles] = useState<AtlasFile[] | null>(null);
  const [cur, setCur] = useState<AtlasFile | null>(null);
  const [loaded, setLoaded] = useState<{ file: AtlasFile; nodes: NodesFile } | null>(null);
  const [geo, setGeo] = useState<TexasGeo | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    loadNodesManifest().catch(() => null).then((raw) => {
      if (!live) return;
      const list = atlasFiles(raw);
      setFiles(list);
      setCur(pickFile(list, { year: sel.year, durationH: sel.duration }));
    });
    loadTexas().then((g) => live && setGeo(g)).catch((e) => live && setError(String(e)));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!cur) return;
    let live = true;
    loadNodesFile(cur.file).then((nodes) => live && setLoaded({ file: cur, nodes })).catch((e) => live && setError(String(e)));
    return () => { live = false; };
  }, [cur]);
  return { files: files ?? [], cur, setCur, loaded, geo, error };
}

export default function Atlas() {
  const { sel } = useApp();
  const { files, cur, setCur, loaded, geo, error } = useAtlasData(sel);
  if (error) return <p className={classes.lede}>Could not load the node results for this page: {error}</p>;
  if (!loaded || !geo) return <div className={classes.loading} aria-busy="true">Loading every node…</div>;
  return <AtlasWithSources nodes={loaded.nodes} geo={geo} sel={sel} files={files} onPick={setCur} busy={cur !== loaded.file} />;
}

/** Adds the optional files (statistics, batteries, price files, county and city) and the v4 stack files (flag on only). */
function AtlasWithSources({ nodes, geo, sel, files, onPick, busy }: {
  nodes: NodesFile; geo: TexasGeo; sel: Selection; files: AtlasFile[]; onPick: (f: AtlasFile) => void; busy: boolean;
}) {
  const { set } = useStackSet(nodes.meta.duration_h, [nodes.meta.year], V4);
  const stats = useStats(nodes.meta.year);
  const batteries = useBatteries();
  const context = useGeoContext(batteries);
  const priceYears = usePriceYears();
  return (
    <AtlasView
      nodes={nodes} geo={geo} sel={sel} stack={set} files={files} onPickFile={onPick} busy={busy}
      stats={stats} batteries={batteries} context={context} priceYears={priceYears}
    />
  );
}

export function AtlasView({ nodes: file, geo, sel, stack = null, files = [], onPickFile, busy = false, stats = null, batteries = null, context = NO_CONTEXT, priceYears = null }: {
  nodes: NodesFile; geo: TexasGeo; sel: Selection; stack?: StackSet | null;
  /** v6: every all-node file (year and duration pills), and what a pill does. */
  files?: AtlasFile[]; onPickFile?: (f: AtlasFile) => void; busy?: boolean;
  /** v6: statistics for this year (adds Volatility and Negative-price share), battery units, county and city data, and the years each node has price files for. */
  stats?: NodeStats | null; batteries?: BatteriesFile | null; context?: Context; priceYears?: Map<string, number[]> | null;
}) {
  const { year, duration_h: durH } = file.meta;
  const all = file.nodes;
  const hubs = useMemo(() => hubRevenue(file), [file]);
  const zones = useMemo(() => zonesOf(all), [all]);
  const zoneOf = useMemo(() => new Map(all.map((n) => [n.code, n.lz])), [all]);
  const outline = useMemo(() => outlinePath(geo), [geo]);
  const where = useMemo(() => placement(file), [file]);

  // One metric menu. Volatility and Negative-price share are offered only when the year has a stats file.
  const menu = useMemo(() => availableMetrics(!!stats), [stats]);
  const [metricPick, setMetric] = useState<AtlasMetric>('rev');
  const metric: AtlasMetric = menu.some((m) => m.id === metricPick) ? metricPick : 'rev';
  const mDef = metricDef(metric);
  const [monthPick, setMonth] = useState<number | null>(null);
  const month = mDef.monthly ? monthPick : null;
  const [layers, setLayers] = useState<LayerState>(NO_LAYERS);
  const [zone, setZone] = useState<string | null>(null);
  const [minRev, setMinRev] = useState(0);
  // An old #/map?loc=<node> link opens on that node; otherwise the rank-1 node.
  const [code, setCode] = useState(() => (all.some((n) => n.code === sel.location) ? sel.location : [...all].sort((a, b) => a.rank - b.rank)[0]?.code));
  // A new file has a different node set: keep the node when it is still there, else the best one.
  useEffect(() => {
    setCode((c) => (all.some((n) => n.code === c) ? c : [...all].sort((a, b) => a.rank - b.rank)[0]?.code));
  }, [all]);
  const node = all.find((n) => n.code === code) ?? null;
  const mapRef = useRef<HTMLDivElement>(null);

  // Compare pins: up to three, kept in the address as `cmp` so Studio and a link back show the same list.
  const [pins, setPins] = useState<CompareEntry[]>(() => (typeof window === 'undefined' ? [] : pinsFromHash(window.location.hash)));
  const updatePins = (next: CompareEntry[]) => {
    setPins(next);
    if (typeof window !== 'undefined') window.history.replaceState(null, '', withCmp(window.location.hash, next));
  };
  const hash = typeof window === 'undefined' ? '' : window.location.hash;

  // v4: Energy | Full stack. Only the Revenue metric, for the full year, has a stack version. The stack file is the realistic mode, the one every node has.
  const [basis, setBasis] = useState<'energy' | 'stack'>('energy');
  const stackFile = V4 ? stack?.realistic.get(file.meta.year) ?? null : null;
  const upperFile = V4 ? stack?.foresight.get(file.meta.year) ?? null : null;
  const stackOn = !!stackFile && basis === 'stack' && metric === 'rev' && month == null;
  const shown = useMemo(() => (stackOn ? withStackRevenue(all, stackFile!) : { nodes: all, missing: 0 }), [stackOn, stackFile, all]);

  const ctx = useMemo(() => ({ hubs, stats }), [hubs, stats]);
  const valueNow = useMemo(
    () => (n: NodeRec) => (month != null && mDef.monthly ? monthValue(n, metric, month) : valueOf(n, metric, ctx)),
    [month, metric, mDef.monthly, ctx],
  );
  const fmtNow = (v: number | null | undefined) => (month != null && mDef.monthly ? usd(v, 2) : fmtValue(metric, v));
  const unitNow = stackOn ? `${TERMS.revenueUnit.label}, full stack, realistic` : month != null && mDef.monthly ? `$/kW in ${MONTHS[month]}` : mDef.unit;
  const label = stackOn ? 'full stack revenue' : month != null && mDef.monthly ? `${mDef.label.toLowerCase()} in ${MONTHS[month]}` : mDef.label.toLowerCase();

  const dimmed = useMemo(() => new Set(minRev > 0 ? all.filter((n) => n.rev < minRev).map((n) => n.code) : []), [all, minRev]);
  const scale = useMemo(() => (month != null ? yearScale(shown.nodes, metric) ?? undefined : undefined), [month, shown, metric]);
  const dots = useMemo(() => buildDots(shown.nodes, valueNow, scale), [shown, valueNow, scale]);
  const top = useMemo(() => rankBy(shown.nodes.filter((n) => n.rev >= minRev), valueNow, zone, TOP_N), [shown, valueNow, zone, minRev]);
  const nShown = all.length - dimmed.size;
  const maxRev = useMemo(() => Math.max(0, ...all.map((n) => n.rev)), [all]);
  const marks = useMemo(() => (batteries ? batteryMarks(batteries.units, layers) : []), [batteries, layers]);
  const totals = useMemo(() => (batteries ? layerTotals(batteries.units) : null), [batteries]);
  const extras = useMemo(() => new Map<string, Extra>(all.map((n) => [n.code, extraFor(n, context)])), [all, context]);

  const mLong = stackOn ? `Full stack revenue, realistic: energy plus ancillary services, ${TERMS.revenueUnit.label}` : month != null && mDef.monthly ? `${mDef.label} in ${MONTHS[month]}, $/kW for the month` : mDef.long;
  // Switching to Full stack while the selected node has no stack result moves the card to the best node that has one.
  const pickBasis = (b: 'energy' | 'stack') => {
    setBasis(b);
    if (b === 'stack' && stackFile && code && !stackFile.nodes[code]) {
      const first = rankBy(withStackRevenue(all, stackFile).nodes, (n) => n.rev, zone, 1)[0];
      if (first) setCode(first.code);
    }
  };

  const choose = (c: string, reveal = false) => {
    setCode(c);
    const lz = zoneOf.get(c);
    if (zone && lz !== zone) setZone(null); // a node outside the filter clears it, so the node is never hidden
    if (reveal) mapRef.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  const mapProps = {
    outline, dots, metric, tone: mDef.tone, zoneOf, zone, dimmed, batteries: marks, selected: code, onSelect: (c: string) => choose(c),
    label: `Map of Texas with ${where.nPlaced} of ${where.nNodes} resource nodes placed, sized and shaded by ${label}${zone ? `, ${zoneShort(zone)} load zone highlighted` : ''}. The ranked list, the search box and the table below give the same nodes as text.`,
  };
  const legend = (
    <>
      <div className={classes.legendRow}>
        <ul className={classes.legend} aria-label="Dot colour and size">
          <li><span className={classes.swatch} data-tier="low" aria-hidden="true" />Lower {label}</li>
          <li><span className={classes.swatch} data-tier="top" data-metric={mDef.tone === 'mint' ? 'capture' : mDef.tone === 'bone' ? 'top10' : 'rev'} aria-hidden="true" />Higher {label}</li>
          {where.nCounty > 0 && <li><span className={classes.ringSwatch} aria-hidden="true" />County-level placement ({where.nCounty})</li>}
          {batteries && layers.operating && totals && <li data-testid="legend-operating"><span className={v6.sqSwatch} data-status="operating" aria-hidden="true" />Operating batteries ({num(totals.operating.count)}, {num(totals.operating.mw)} MW)</li>}
          {batteries && layers.planned && totals && <li data-testid="legend-planned"><span className={v6.sqSwatch} data-status="planned" aria-hidden="true" />Planned batteries ({num(totals.planned.count)}, {num(totals.planned.mw)} MW)</li>}
        </ul>
        <p className={classes.small}>{num(where.nUnplaced)} nodes are not on the map yet. Click a dot, pick from the list, or search.</p>
      </div>
      {batteries && (layers.operating || layers.planned) && (
        <p className={classes.small} data-testid="legend-source">
          Squares are batteries sized by MW. Source: {layerSource(batteries)}.
        </p>
      )}
      {stackOn && (
        <p className={classes.small} data-testid="atlas-stack-note">
          Full stack, realistic mode, {yearTag(stackFile!.meta)}, {file.meta.duration_h}-hour battery. The colour scale is rebuilt from these values.
          {isUpperBoundYear(stackFile!.meta.year) && <> {AS_UPPER_BOUND_NOTE}</>}
          {shown.missing > 0 && <> {num(shown.missing)} nodes have no stack result yet and are not drawn.</>}
        </p>
      )}
      <p className={classes.small} data-testid="atlas-look">
        What to look for: bigger, darker dots mean higher {label}. Neighbouring dots can differ a lot{strayStory(file).tailCount > 0 ? `; ${num(strayStory(file).tailCount)} nodes earn ${TAIL_RATIO}× their hub or more` : ''}.
      </p>
    </>
  );

  return (
    <div className={classes.page}>
      <header className={classes.intro}>
        <p className={classes.eyebrow}>Nodes · {yearPill(year)} · {durH}-hour battery · {TERMS.revenueUnit.label} ({PER_KW_PER_YEAR})</p>
        <h1 className={classes.h1}>Every node, one map.</h1>
        <p className={classes.lede} data-testid="atlas-lede">
          {num(where.nNodes)} ERCOT resource nodes have complete {year} prices. {num(where.nPlaced)} of them are placed on the map from public plant
          records and ERCOT's interconnection queue. The other {num(where.nUnplaced)} are listed and counted below; no location is guessed.
        </p>
      </header>

      <div className={classes.grid} ref={mapRef}>
        <section className={classes.panel} aria-labelledby="atlas-map-title">
          <h2 id="atlas-map-title" className={classes.srOnly}>Map of every placed node</h2>
          <div className={classes.controls}>
            {files.length > 0 && <YearPills files={files} year={year} durationH={durH} busy={busy} onPick={(f) => onPickFile?.(f)} />}
            <div className={v6.tools}>
              <MetricMenu metrics={menu} value={metric} onChange={(m) => { setMetric(m); if (m !== 'rev') setBasis('energy'); }} />
              {stackFile && metric === 'rev' && month == null && (
                <div className={classes.pills} role="group" aria-label="Revenue basis">
                  {(['energy', 'stack'] as const).map((b) => (
                    <button key={b} type="button" className={classes.pill} aria-pressed={basis === b} onClick={() => pickBasis(b)} data-testid={`basis-${b}`}>
                      {b === 'energy' ? 'Energy' : 'Full stack'}
                    </button>
                  ))}
                </div>
              )}
              <LayerSwitches layers={layers} onChange={setLayers} ready={!!batteries} />
            </div>
            <MonthPlay metric={metric} month={month} onChange={setMonth} />
            <div className={v6.tools}>
              <div className={classes.zones} role="group" aria-label="Load zone">
                {[null, ...zones].map((z) => (
                  <button key={z ?? 'all'} type="button" className={classes.zone} aria-pressed={zone === z} onClick={() => setZone(z)}>{z ? zoneShort(z) : 'All'}</button>
                ))}
              </div>
              <MinRevenue max={maxRev} value={minRev} onChange={setMinRev} shown={nShown} total={all.length} />
            </div>
          </div>
          <p className={classes.meta} data-testid="atlas-metric-long">{mLong}, {year}{zone ? ` · ${zoneShort(zone)} load zone` : ''}</p>
          {stackOn && <FixtureBanner files={[stackFile]} />}
          {V4 ? (
            <Suspense fallback={<><AtlasMap {...mapProps} />{legend}</>}>
              <AtlasSite {...mapProps}>{legend}</AtlasSite>
            </Suspense>
          ) : <><AtlasMap {...mapProps} />{legend}</>}
          <CompareTray pins={pins} onRemove={(c) => updatePins(removePin(pins, c))} href={compareLink(hash, pins)} />
          <Select
            className={classes.search} label="Find any node" placeholder="Type a node, substation or zone" searchable clearable={false} limit={50}
            data={all.map((n) => ({ value: n.code, label: `${n.code}${n.sub ? ` · ${n.sub}` : ''} · ${zoneShort(n.lz)}${placed(n) ? '' : ' · not on map'}` }))}
            value={null} onChange={(c) => c && choose(c)} nothingFoundMessage="No match" comboboxProps={{ withinPortal: true }}
          />
        </section>

        <div className={classes.side}>
          {node && (
            <NodeCard
              node={node} file={file} hubs={hubs} sel={sel} stackOn={stackOn} stackFile={stackFile} upperFile={upperFile} metric={metric}
              bigValue={fmtNow(valueNow(node))} unit={unitNow} hash={hash} priceYears={priceYears}
              pinned={pins.some((p) => p.location === node.code)} full={pins.length >= 3}
              onAdd={(entry) => updatePins(addPin(pins, entry))}
            />
          )}
          <TopList nodes={top} label={label} zone={zone} hubs={hubs} selected={code} onSelect={(c) => choose(c)} stackFile={stackOn ? stackFile : null} value={valueNow} fmt={fmtNow} />
        </div>
      </div>

      <Stray file={file} />
      <Unplaced file={file} where={where} />
      <Screener file={file} hubs={hubs} zone={zone} minRev={minRev} extras={extras} selected={code} onSelect={(c) => choose(c, true)} />
    </div>
  );
}

// ------------------------------------------------------------ selected node

function NodeCard({ node, file, hubs, metric, bigValue, unit, hash, priceYears, pinned, full, onAdd, stackOn = false, stackFile = null, upperFile = null }: {
  node: NodeRec; file: NodesFile; hubs: Map<string, number>; sel: Selection; metric: AtlasMetric; bigValue: string; unit: string; hash: string;
  priceYears: Map<string, number[]> | null; pinned: boolean; full: boolean; onAdd: (e: CompareEntry) => void;
  stackOn?: boolean; stackFile?: StackFile | null; upperFile?: StackFile | null;
}) {
  const row = stackOn ? stackFile?.nodes[node.code] ?? null : null;
  const upper = stackOn ? upperFile?.nodes[node.code] ?? null : null;
  const ratio = ratioOf(node, hubs);
  const max = Math.max(...node.monthly, 0);
  const { year, duration_h: durH } = file.meta;
  const tone = metricDef(metric).tone;
  const stats: { id: string; label: string; value: string; term?: string }[] = [
    { id: 'rev', label: 'Revenue', value: usd(node.rev, 1), term: 'usd_per_kw_yr' },
    { id: 'ratio', label: node.hub ? `vs ${node.hub}` : 'vs own hub', value: fmtRatio(ratio) },
    { id: 'da', label: TERMS.dayAheadPlan.label, value: usd(node.da_rev, 1), term: 'da' },
    { id: 'capture', label: TERMS.captureRate.label, value: pct(node.capture), term: 'capture_rate' },
    { id: 'top10', label: TERMS.top10DayShare.label, value: pct(node.top10), term: 'top10_day_share' },
    { id: 'cycles', label: 'Cycles a year', value: num(node.cycles), term: 'cycles' },
  ];

  // Studio, Day replay and Prices open at this node when it has a price file; otherwise at its hub, which always has one.
  const py = priceYear(priceYears?.get(node.code), year);
  const hubYear = node.hub ? priceYear(priceYears?.get(node.hub), year) : null;
  const target = py != null ? { code: node.code, y: py } : hubYear != null && node.hub ? { code: node.hub, y: hubYear } : null;
  const known = priceYears != null;
  return (
    <section className={classes.panel} aria-labelledby="node-title" data-testid="node-card">
      <p className={classes.meta}>Selected node · rank {node.rank} of {file.meta.n_nodes}</p>
      <h2 id="node-title" className={classes.nodeCode}>{node.code}</h2>
      <p className={classes.nodeSub}>{node.lz ?? 'No load zone'}{node.sub ? ` · substation ${node.sub}` : ''}{node.prec === 'county' && node.county ? ` · ${node.county} County` : ''}</p>
      <p className={classes.bigValue} data-metric={tone === 'mint' ? 'capture' : tone === 'bone' ? 'top10' : 'rev'} data-testid="node-value">
        {stackOn ? (row ? usd(row.total, 1) : '–') : bigValue}
      </p>
      <p className={classes.meta}>{unit}</p>
      {stackOn && (
        <p className={classes.small} data-testid="node-stack">
          {row
            ? <>Energy {usd(row.energy, 1)} + ancillary {usd(asOf(row), 1)}. {upper ? <>Range: {usd(row.total, 1)} realistic to {usd(upper.total, 1)} perfect-foresight upper bound.</> : upperFile ? 'No upper bound computed for this node yet.' : null}</>
            : 'No full stack result for this node yet.'}
          {row && ` Products: ${(['regup', 'regdn', 'rrs', 'ecrs', 'nsrs'] as const).map((p) => `${PRODUCT_LABEL[p]} ${usd(row[p], 1)}`).join(', ')}.`}
        </p>
      )}
      <dl className={classes.stats}>
        {stats.map((s) => (
          <div key={s.id}>
            <dt>{s.label}{s.term && <Info terms={s.term} size={12} />}</dt>
            <dd data-testid={`stat-${s.id}`}>{s.value}</dd>
          </div>
        ))}
      </dl>
      <p className={classes.meta}>Revenue by month · $/kW</p>
      <ol className={classes.months} aria-label={`Perfect-foresight revenue by month for ${node.code}, dollars per kW`}>
        {node.monthly.map((v, i) => (
          <li key={MONTHS[i]}>
            <span className={classes.monthBar} style={{ height: `${max > 0 ? (Math.max(v, 0) / max) * 100 : 0}%` }} aria-hidden="true" />
            <span className={classes.monthLabel} aria-hidden="true">{MONTHS[i][0]}</span>
            <span className={classes.srOnly}>{MONTHS[i]}: {usd(v, 2)}</span>
          </li>
        ))}
      </ol>
      <p className={classes.small} data-testid="geo-note">{geoNote(node)}</p>
      <p className={classes.small}>
        The ratio divides by {node.hub ?? 'the hub'} in the same all-node run ({usd(node.hub ? hubs.get(node.hub) : null, 1)}), so node and hub are on identical prices.
      </p>
      <p className={classes.small} data-testid="node-battery">
        These figures are for a {durH}-hour battery, {num(file.meta.rte * 100, 0)}% round trip, {usd(file.meta.deg_cost_per_mwh, 0)}/MWh degradation.
        The buttons below keep the battery in the address, so Battery shows the same figures only with those settings.
      </p>
      <div className={v6.actions} data-testid="node-actions">
        {target && (
          <>
            <a className={v6.act} data-primary href={nodeLink('studio', hash, target.code, target.y, durH)} data-testid="act-studio">Run in Battery</a>
            <a className={v6.act} href={nodeLink('day', hash, target.code, target.y, durH)} data-testid="act-day">Replay its best day</a>
            <a className={v6.act} href={nodeLink('prices', hash, target.code, target.y, durH)} data-testid="act-prices">Prices</a>
          </>
        )}
        <button
          type="button" className={v6.act} data-testid="act-compare" disabled={py == null || pinned || full}
          onClick={() => py != null && onAdd({ location: node.code, year: py, durationH: durH })}
        >
          {pinned ? 'In compare' : 'Add to compare'}
        </button>
      </div>
      {known && py == null && (
        <p className={classes.small} data-testid="act-note">
          {node.code} has no price file yet, so it cannot be run on its own.{target ? ` The links above open its hub, ${target.code}.` : ''}
        </p>
      )}
      <p className={classes.srOnly} aria-live="polite">Selected {node.code}, rank {node.rank} of {file.meta.n_nodes}.</p>
    </section>
  );
}

function TopList({ nodes, label, zone, hubs, selected, onSelect, stackFile = null, value, fmt }: {
  nodes: NodeRec[]; label: string; zone: string | null; hubs: Map<string, number>; selected: string | null; onSelect: (code: string) => void; stackFile?: StackFile | null;
  value: (n: NodeRec) => number | null; fmt: (v: number | null) => string;
}) {
  return (
    <section className={classes.panel} aria-labelledby="top-title">
      <h2 id="top-title" className={classes.cardTitle}>Top {TOP_N} nodes by {label}{zone ? `, ${zoneShort(zone)}` : ''}</h2>
      <ol className={classes.top} data-testid="top-list">
        {nodes.map((n, i) => (
          <li key={n.code}>
            <button type="button" className={classes.topBtn} aria-pressed={n.code === selected} onClick={() => onSelect(n.code)}>
              <span className={classes.topNum}>{i + 1}</span>
              <span className={classes.topName}>
                <span className={classes.mono}>{n.code}</span>
                <span className={classes.topSub}>{n.lz ?? 'No zone'}{placed(n) ? '' : ' · not on map'}</span>
              </span>
              <span className={classes.topVal}>
                <span className={classes.mono}>{fmt(value(n))}</span>
                <span className={classes.topSub}>{stackFile ? `Energy ${usd(stackFile.nodes[n.code]?.energy, 1)}` : `${fmtRatio(ratioOf(n, hubs))} hub`}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ------------------------------------------------------------ node vs hub distribution

function Stray({ file }: { file: NodesFile }) {
  const { buckets, total, noHub } = ratioBuckets(file);
  const rows = percentileRows(file);
  const story = strayStory(file);
  const band = Math.round((BUCKETS[1].hi - 1) * 100);
  const maxN = Math.max(...buckets.map((b) => b.n), 1);
  return (
    <section className={classes.section} aria-labelledby="stray-title">
      <p className={classes.eyebrow}>How far nodes stray from their hub</p>
      <h2 id="stray-title" className={classes.h2} data-testid="stray-title">
        {story.withinShare != null && <>{pct(story.withinShare)} of nodes earn within {band}% of their hub. </>}
        {strayStory(file).tailCount > 0 && story.maxRatio != null && <>{strayStory(file).tailCount} earn {TAIL_RATIO} to {story.maxRatio.toFixed(1)} times as much.</>}
      </h2>
      <div className={classes.pair}>
        <article className={classes.card}>
          <h3 className={classes.cardTitle}>Nodes by revenue relative to own hub</h3>
          <p className={classes.meta}>{total} nodes · {file.meta.year} · {file.meta.duration_h}-hour battery{noHub ? ` · ${noHub} without a load zone left out` : ''}</p>
          <ul className={classes.buckets} data-testid="buckets">
            {buckets.map((b) => (
              <li key={b.label}>
                <span className={classes.bucketLabel}>{b.label}</span>
                <span className={classes.bucketTrack} aria-hidden="true"><span className={classes.bucketFill} data-tone={b.tone} style={{ width: `${(b.n / maxN) * 100}%` }} /></span>
                <span className={classes.bucketCount}>{b.n} · {pct(b.share)}</span>
              </li>
            ))}
          </ul>
          <p className={classes.small}>Each class includes its lower edge. Green is a premium over the hub; orange is the tail at {BUCKETS[3].lo} times and above.</p>
        </article>
        <article className={classes.card}>
          <h3 className={classes.cardTitle}>Revenue percentiles</h3>
          <p className={classes.meta}>{TERMS.revenueUnit.label}, and as a multiple of own hub</p>
          <div className={classes.tableBox} tabIndex={0} role="region" aria-label="Revenue percentiles table, scrolls sideways when it does not fit">
            <table className={classes.table} data-testid="percentiles">
              <thead><tr><th scope="col">Percentile</th><th scope="col" className={classes.num}>{TERMS.revenueUnit.label}</th><th scope="col" className={classes.num}>vs hub</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.label}>
                    <th scope="row" className={classes.mono}>{r.label}</th>
                    <td className={classes.num}>{usd(r.rev, 1)}</td>
                    <td className={classes.num} data-tail={r.ratio >= TAIL_RATIO || undefined}>{fmtRatio(r.ratio)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={classes.small}>
            Each column is its own percentile, so a row is not one node. Ratios divide by hub revenue from the same bulk price files, so node and hub are on identical data.
          </p>
        </article>
      </div>
    </section>
  );
}

function Unplaced({ file, where }: { file: NodesFile; where: ReturnType<typeof placement> }) {
  return (
    <section className={classes.note} aria-labelledby="unplaced-title">
      <div>
        <h2 id="unplaced-title" className={classes.cardTitle} data-testid="unplaced-title">{num(where.nUnplaced)} nodes are waiting for a location</h2>
        <p>
          ERCOT publishes prices by node name, not by coordinates. Locations come from EIA plant records and ERCOT's interconnection queue,
          matched node by node ({where.nCounty} of the {where.nPlaced} only to a county).
          {where.topUnplaced > 0 && <> {where.topUnplaced} of the top {where.topK} earners are not placed yet, so the map understates the tail.</>}
          {' '}Every node is in the table below, placed or not. Nodes that started, retired or had data gaps in {file.meta.year} ({num(file.meta.n_nodes_in_data - file.meta.n_nodes)} of {num(file.meta.n_nodes_in_data)}) are left out of the run.
        </p>
      </div>
    </section>
  );
}

