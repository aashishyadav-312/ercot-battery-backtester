// The watchlist (`#/watch`, v9 Step 2). For each watched node: last week's 2 h spread against the weeks before, month to date against
// the same days last year, the 30-day rank and its change, and batteries added nearby. For each battery: its latest month and rank
// change. Then the saved runs and "This week in ERCOT storage". The address holds the list (`#/watch?n=A,B&a=X`), so it can be shared.
// Numbers come from digest/latest.json (Step 1) and the fleet files; nothing is typed here.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Skeleton } from '@mantine/core';
import { usd, num } from '../../data/format';
import { useLive } from '../../v7/data/live';
import { reportHash } from '../../v7/nodes/links';
import { parseTop } from '../../v7/home/topNodes';
import { topLabel } from '../../v7/nodes/rank';
import { assetHash } from '../../v8/fleet/model';
import { useAssetFile } from '../../v8/fleet/assetData';
import { headline, monthLabel, monthRows, movedText } from '../../v8/fleet/assetModel';
import { clearOldSaved, readOldSaved, withMigratedRuns } from './migrate';
import { hasIncoming, newCodes, parseIncoming, watchHash } from './address';
import { nodeRow, useDigest, type Digest, type NodeRow } from './digest';
import { MAX_PICK, compareHash, dirOf, pointsText, savedDate, shortDate, signedPct, weekText } from './format';
import { StarIcon } from './StarIcon';
import { Spark } from './Spark';
import { SubscribeSlot } from './SubscribeSlot';
import { WatchButton } from './WatchButton';
import { isEmpty, merge, remove, removeRun, renameRun, useWatch } from './store';
import classes from './Watch.module.css';

/** The query part of the hash now in the address. */
function useQuery(): string {
  const read = () => { const h = window.location.hash; const i = h.indexOf('?'); return i < 0 ? '' : h.slice(i + 1); };
  const [q, setQ] = useState(read);
  useEffect(() => {
    const on = () => setQ(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return q;
}
const go = (hash: string) => { window.history.replaceState(null, '', hash); window.dispatchEvent(new HashChangeEvent('hashchange')); };

export default function WatchPage() {
  const watch = useWatch();
  const { state } = watch;
  const query = useQuery();
  const digest = useDigest();
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState<string[]>([]);

  // Runs saved under the old key (the Battery page's Saved menu) come over every time the page opens; the old key is cleared after.
  const migrated = useRef(false);
  useEffect(() => {
    if (migrated.current) return;
    migrated.current = true;
    const old = readOldSaved();
    if (!old.length) return;
    const next = withMigratedRuns(watch.state, old);
    if (next !== watch.state) watch.set(next);
    clearOldSaved();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A shared address: merge it straight in when the list is empty, otherwise ask first.
  const incoming = useMemo(() => parseIncoming(query), [query]);
  const fresh = useMemo(() => newCodes(state, incoming), [state, incoming]);
  const handled = useRef('');
  useEffect(() => {
    if (!hasIncoming(incoming) || handled.current === query) return;
    if (isEmpty(state) || !hasIncoming(fresh)) {
      handled.current = query;
      if (hasIncoming(fresh)) { watch.set(merge(state, fresh)); setNote(`Added ${fresh.nodes.length + fresh.assets.length} from the link.`); }
      go('#/watch');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, state]);
  const asking = hasIncoming(incoming) && hasIncoming(fresh) && !isEmpty(state);

  useEffect(() => { setPicked((p) => p.filter((c) => state.nodes.includes(c))); }, [state.nodes]);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(''), 4000);
    return () => clearTimeout(t);
  }, [note]);

  const copyLink = () => {
    const url = `${window.location.origin}${window.location.pathname}${watchHash(state)}`;
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(() => setNote('Link copied. Anyone who opens it can add these to their own list.'), () => setNote('Could not copy. Copy the address from the bar after opening it.'));
    else setNote('Could not copy. Copy the address from the bar after opening it.');
  };

  const empty = isEmpty(state);
  const rows = useMemo(() => state.nodes.map((c) => nodeRow(c, digest.latest)), [state.nodes, digest.latest]);
  const cmp = compareHash(picked);
  const week = weekText(digest.latest?.week ?? null);
  const through = shortDate(digest.latest?.through ?? null, true);

  return (
    <div className={classes.page} data-testid="watch-page">
      <section className={classes.head} aria-label="Watchlist">
        <p className={classes.eyebrow}>Watchlist</p>
        <h1 className={classes.title}>Your watchlist</h1>
        <p className={classes.meta} data-testid="watch-meta">
          {empty ? 'Nodes and batteries you watch, with what changed at each last week.'
            : `${state.nodes.length} ${state.nodes.length === 1 ? 'node' : 'nodes'} and ${state.assets.length} ${state.assets.length === 1 ? 'battery' : 'batteries'}.`}
          {' '}Saved in this browser only{week ? <>. Weekly numbers: {week}{through ? `, prices through ${through}` : ''}</> : ''}.
        </p>
        {!empty && (
          <div className={classes.actions}>
            <Button variant="default" size="md" radius="xl" onClick={copyLink} data-testid="watch-copy">Copy link to this list</Button>
          </div>
        )}
        <p className={classes.status} role="status" aria-live="polite">{note}</p>
        {!watch.persisted && <p className={classes.notice}>This browser is not letting the site save the list, so it lasts for this visit only. The link above still holds it.</p>}
      </section>

      {asking && (
        <div className={classes.banner} data-testid="watch-incoming">
          <p>This link carries {fresh.nodes.length} {fresh.nodes.length === 1 ? 'node' : 'nodes'} and {fresh.assets.length} {fresh.assets.length === 1 ? 'battery' : 'batteries'} that are not on your list. Add them?</p>
          <Button size="md" radius="xl" onClick={() => { watch.set(merge(state, fresh)); setNote('Added from the link.'); go('#/watch'); }} data-testid="watch-incoming-add">Add to my list</Button>
          <Button variant="default" size="md" radius="xl" onClick={() => go('#/watch')}>Not now</Button>
        </div>
      )}

      {empty ? <Examples /> : (
        <>
          <NodesSection rows={rows} loading={digest.loading} digest={digest.latest} picked={picked} setPicked={setPicked} compare={cmp} />
          <BatteriesSection />
        </>
      )}

      <RunsSection />
      <ThisWeek digest={digest.latest} loading={digest.loading} />
      <SubscribeSlot />
    </div>
  );
}

// ------------------------------------------------------------------ empty state

function Examples() {
  const top = useLive<unknown>('reports/top.json');
  const rows = useMemo(() => (top.data !== undefined ? parseTop(top.data, 3) : []), [top.data]);
  return (
    <section className={classes.card} aria-label="Start a watchlist" data-testid="watch-empty">
      <div>
        <h2 className={classes.h2}>Nothing watched yet</h2>
        <p className={classes.sub}>Press Watch on a node report or a battery page. Each week this page says what changed there.{rows.length ? ' Here are three nodes near the top of the ranking to start with.' : ''}</p>
      </div>
      {top.loading ? <Skeleton height={96} radius="lg" /> : rows.length ? (
        <div className={classes.examples}>
          {rows.map((r) => (
            <div key={r.code} className={classes.example} data-testid="watch-example">
              <div>
                <a className={classes.code} href={reportHash(r.code, { durationH: 2 })}>{r.code}</a>
                <span className={classes.sub2}>{[r.hub, r.county ? `${r.county} County` : null].filter(Boolean).join(' · ')}</span>
                <span className={classes.sub2}>{topLabel(r.percentile)} · P50 {usd(r.value, 0)} per kW-yr</span>
              </div>
              <WatchButton kind="node" id={r.code} size="sm" />
            </div>
          ))}
        </div>
      ) : (
        <p className={classes.notice}>Open the <a href="#/nodes" className={classes.link}>Nodes map</a> or a <a href="#/fleet" className={classes.link}>battery in the Fleet</a> and press Watch.</p>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ nodes

function NodesSection({ rows, loading, digest, picked, setPicked, compare }: {
  rows: NodeRow[]; loading: boolean; digest: Digest | null; picked: string[]; setPicked: (f: (p: string[]) => string[]) => void; compare: string | null;
}) {
  const watch = useWatch();
  if (!rows.length) return null;
  const toggle = (c: string) => setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : p.length >= MAX_PICK ? p : [...p, c]));
  return (
    <section className={classes.card} aria-label="Your nodes" data-testid="watch-nodes">
      <div className={classes.sectionHead}>
        <div>
          <h2 className={classes.h2}>Your nodes</h2>
          <p className={classes.sub}>2 h battery, perfect foresight. Spread is the average daily gap between the best two hours to charge and the best two to discharge.</p>
        </div>
        {compare
          ? <Button component="a" href={compare} size="md" radius="xl" data-testid="watch-compare">Compare {picked.length} in Battery</Button>
          : <span className={classes.lab}>Tick two or three to compare</span>}
      </div>
      {!loading && !digest && <p className={classes.notice} data-testid="watch-no-digest">No weekly numbers on the site yet. They appear after the next Monday update; until then each node links to its report.</p>}
      <div className={classes.box}>
        <table className={classes.table}>
          <caption className={classes.srOnly}>Watched nodes and what changed last week</caption>
          <thead>
            <tr>
              <th scope="col"><span className={classes.srOnly}>Compare</span></th>
              <th scope="col">Node</th>
              <th scope="col" className={classes.num}>Spread, last week</th>
              <th scope="col" className={classes.num}>5 weeks</th>
              <th scope="col" className={classes.num}>Month to date</th>
              <th scope="col" className={classes.num}>30-day rank</th>
              <th scope="col" className={classes.num}>Batteries added nearby</th>
              <th scope="col"><span className={classes.srOnly}>Remove</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => <NodeRowView key={r.code} row={r} index={i} picked={picked.includes(r.code)} full={picked.length >= MAX_PICK} onPick={() => toggle(r.code)} onRemove={() => watch.set(remove(watch.state, 'node', r.code))} wait={loading} />)}
          </tbody>
        </table>
      </div>
      <p className={classes.footnote}>Spread change compares the week with the average of the 4 weeks before it. Month to date is revenue so far this month against the same days last year, per kW of battery. Rank is the share of resource nodes this one beat over the last 30 days (hubs and load zones are not ranked); a change is in points on that scale.</p>
    </section>
  );
}

function Delta({ frac, text, label }: { frac: number | null; text?: string; label?: string }) {
  const dir = dirOf(frac);
  const arrow = dir === 'up' ? '▲ ' : dir === 'down' ? '▼ ' : '';
  return <span className={classes.delta} data-dir={dir} aria-label={label}>{arrow}{text ?? signedPct(frac)}</span>;
}

function NodeRowView({ row, index, picked, full, onPick, onRemove, wait }: { row: NodeRow; index: number; picked: boolean; full: boolean; onPick: () => void; onRemove: () => void; wait: boolean }) {
  const href = reportHash(row.code, { durationH: 2 });
  const dash = <span className={classes.none}>{wait ? '…' : '–'}</span>;
  return (
    <tr style={{ animationDelay: `${Math.min(index, 10) * 40}ms` }} data-testid="watch-node-row">
      <td className={classes.pick}>
        <input type="checkbox" className={classes.check} checked={picked} disabled={!picked && full} onChange={onPick} aria-label={`Compare ${row.code}`} />
      </td>
      <th scope="row"><a className={classes.code} href={href}>{row.code}</a></th>
      <td className={classes.num} data-label="Spread, last week" data-testid="watch-spread">
        {row.spread7 === null ? dash : (<><span className={classes.big}>{usd(row.spread7, 1)}</span><Delta frac={row.spreadChange} text={row.spreadChange === null ? undefined : `${signedPct(row.spreadChange)} vs 4 weeks`} /></>)}
      </td>
      <td className={classes.num} data-label="5 weeks"><Spark values={row.spark} label={`${row.code} spread by week`} /></td>
      <td className={classes.num} data-label="Month to date" data-testid="watch-mtd">
        {row.mtd === null ? dash : (<><span className={classes.big}>{usd(row.mtd, 2)}</span><Delta frac={row.mtdChange} text={row.mtdLastYear === null ? 'no year-ago figure' : `${signedPct(row.mtdChange)} vs ${usd(row.mtdLastYear, 2)} a year ago`} /></>)}
      </td>
      <td className={classes.num} data-label="30-day rank" data-testid="watch-rank">
        {row.pct30 === null ? dash : (<><span className={classes.big}>{topLabel(row.pct30)}</span><Delta frac={row.rankMoved === null ? null : row.rankMoved / 100} text={pointsText(row.rankMoved)} /></>)}
      </td>
      <td className={classes.num} data-label="Added nearby" data-testid="watch-added">
        {!row.known ? dash : !row.addedKnown ? <span className={classes.none} title="Counted from the next monthly battery list update">Not tracked yet</span> : row.added.length === 0 ? <span className={classes.none}>None</span> : (
          <span title={row.added.map((a) => `${a.name}${a.mw ? `, ${num(a.mw)} MW` : ''}`).join('\n')}>
            <span className={classes.big}>{row.added.length}</span>
            <span className={classes.delta} data-dir="flat">{row.added.slice(0, 2).map((a) => a.name).join(', ')}{row.added.length > 2 ? ` +${row.added.length - 2}` : ''}</span>
          </span>
        )}
      </td>
      <td><button type="button" className={classes.iconBtn} onClick={onRemove} aria-label={`Stop watching ${row.code}`} data-testid="watch-remove"><StarIcon filled size={16} /></button></td>
    </tr>
  );
}

// ------------------------------------------------------------------ batteries

function BatteriesSection() {
  const watch = useWatch();
  const ids = watch.state.assets;
  if (!ids.length) return null;
  return (
    <section className={classes.card} aria-label="Your batteries" data-testid="watch-assets">
      <div>
        <h2 className={classes.h2}>Your batteries</h2>
        <p className={classes.sub}>Estimated from ERCOT&apos;s public 60-day disclosure, one month at a time, so the newest month is about 2 to 3 months old.</p>
      </div>
      <div className={classes.box}>
        <table className={classes.table} style={{ minWidth: 640 }}>
          <caption className={classes.srOnly}>Watched batteries and their latest month</caption>
          <thead>
            <tr>
              <th scope="col">Battery</th>
              <th scope="col" className={classes.num}>Latest month</th>
              <th scope="col" className={classes.num}>Estimated</th>
              <th scope="col" className={classes.num}>Rank</th>
              <th scope="col"><span className={classes.srOnly}>Remove</span></th>
            </tr>
          </thead>
          <tbody>
            {ids.map((id, i) => <AssetRow key={id} id={id} index={i} onRemove={() => watch.set(remove(watch.state, 'asset', id))} />)}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function AssetRow({ id, index, onRemove }: { id: string; index: number; onRemove: () => void }) {
  const file = useAssetFile(id);
  const head = useMemo(() => (file.data ? headline(monthRows(file.data)) : null), [file.data]);
  const missing = file.status === 'missing';
  const moved = head ? movedText(head.moved) : null;
  return (
    <tr style={{ animationDelay: `${Math.min(index, 10) * 40}ms` }} data-testid="watch-asset-row">
      <th scope="row">
        <a className={classes.code} href={assetHash(id)}>{file.data?.name ?? id}</a>
        <span className={classes.sub2}>{file.data ? [file.data.owner, file.data.county ? `${file.data.county} County` : null, `${num(file.data.mw, file.data.mw % 1 ? 1 : 0)} MW`].filter(Boolean).join(' · ') : missing ? 'No page for this battery yet' : 'Loading…'}</span>
      </th>
      <td className={classes.num} data-label="Latest month">{head ? monthLabel(head.month) : <span className={classes.none}>–</span>}</td>
      <td className={classes.num} data-label="Estimated">{head && head.perKw !== null ? <><span className={classes.big}>{usd(head.perKw, 2)}</span><span className={classes.delta} data-dir="flat">per kW</span></> : <span className={classes.none}>–</span>}</td>
      <td className={classes.num} data-label="Rank">
        {head && head.rank !== null ? (<><span className={classes.big}>#{num(head.rank)}</span><Delta frac={head.moved === null ? null : head.moved / 100} text={moved ? moved.replace(' since last month', '') : 'no earlier rank'} /></>) : <span className={classes.none}>–</span>}
      </td>
      <td><button type="button" className={classes.iconBtn} onClick={onRemove} aria-label={`Stop watching ${file.data?.name ?? id}`} data-testid="watch-remove"><StarIcon filled size={16} /></button></td>
    </tr>
  );
}

// ------------------------------------------------------------------ saved runs

function RunsSection() {
  const watch = useWatch();
  const { runs } = watch.state;
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  if (!runs.length) return null;
  const save = (saved: string) => { watch.set(renameRun(watch.state, saved, draft)); setEditing(null); };
  return (
    <section className={classes.card} aria-label="Saved runs" data-testid="watch-runs">
      <div>
        <h2 className={classes.h2}>Saved runs</h2>
        <p className={classes.sub}>Battery runs you kept. Each opens with its inputs filled in. They live in this browser only.</p>
      </div>
      <ul className={classes.runs}>
        {runs.map((r) => (
          <li key={r.saved + r.query} className={classes.run} data-testid="watch-run">
            {editing === r.saved ? (
              <form className={classes.rename} onSubmit={(e) => { e.preventDefault(); save(r.saved); }}>
                <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={120} aria-label="Run name" autoFocus />
                <Button type="submit" size="sm" radius="xl">Save</Button>
                <Button type="button" variant="default" size="sm" radius="xl" onClick={() => setEditing(null)}>Cancel</Button>
              </form>
            ) : (
              <>
                <div className={classes.runName}>
                  <a href={`#/battery?${r.query}`} data-testid="watch-run-open">{r.name}</a>
                  <span className={classes.runWhen}>Saved {savedDate(r.saved)}</span>
                </div>
                <button type="button" className={classes.iconBtn} onClick={() => { setEditing(r.saved); setDraft(r.name); }} aria-label={`Rename ${r.name}`}>Rename</button>
                <button type="button" className={classes.iconBtn} onClick={() => watch.set(removeRun(watch.state, r.saved))} aria-label={`Delete ${r.name}`} data-testid="watch-run-delete">Delete</button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------ this week

function ThisWeek({ digest, loading }: { digest: Digest | null; loading: boolean }) {
  const week = weekText(digest?.week ?? null);
  const lists: { title: string; items: string[]; none: string; note?: string }[] = digest ? [
    { title: 'Biggest movers', items: digest.brief.movers, none: 'No node moved far enough to list.', note: 'Ranked by the mean daily spread, so one or two spike days can drive a big move. Open a report for the whole range.' },
    { title: 'New in the queue', items: digest.brief.queue, none: 'No new queue entries since the last update.' },
    { title: 'Fleet leaders', items: digest.brief.fleet, none: 'No fleet figures yet.' },
  ] : [];
  return (
    <section className={classes.card} aria-label="This week in ERCOT storage" data-testid="watch-week">
      <div>
        <h2 className={classes.h2}>This week in ERCOT storage</h2>
        <p className={classes.sub}>{week ? `Week of ${week}.` : 'The same three lists the Monday email carries.'}</p>
      </div>
      {loading ? <Skeleton height={120} radius="lg" /> : !digest ? (
        <p className={classes.notice}>The first weekly brief is published on a Monday. Nothing is on the site yet.</p>
      ) : (
        <div className={classes.lists}>
          {lists.map((l) => (
            <div key={l.title} className={classes.list}>
              <span className={classes.lab}>{l.title}</span>
              {l.items.length ? <ul>{l.items.map((t, i) => <li key={i}>{t}</li>)}</ul> : <p className={classes.none2}>{l.none}</p>}
              {l.items.length > 0 && l.note && <p className={classes.listNote}>{l.note}</p>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
