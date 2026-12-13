import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../state';
import { loadPriceIndex } from '../data/loader';
import type { Coverage } from '../custom/params';
import { loadNodesIndex } from '../v6/prices';
import { StudioView } from '../v6/studio/StudioView';
import { buildCoverage } from '../v6/studio/model';
import classes from './Studio.module.css';

/** Battery > Run. The battery view is the v6 Studio (src/v6/studio): any location, solved live on the worker pool. */
export default function Studio() {
  const { index, nodes } = useApp();
  const [prices, setPrices] = useState<Awaited<ReturnType<typeof loadPriceIndex>> | null>(null);
  const [nodeFiles, setNodeFiles] = useState<Awaited<ReturnType<typeof loadNodesIndex>> | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    loadPriceIndex().then(setPrices).catch((e) => setError(String(e)));
    loadNodesIndex().then(setNodeFiles).catch(() => setNodeFiles(null)); // the node files are optional
  }, []);
  const all = useMemo<Coverage[] | null>(() => (prices && nodeFiles !== undefined ? buildCoverage(prices, nodeFiles) : null), [prices, nodeFiles]);
  if (error) return <p className={classes.lede}>Could not load the price files: {error}</p>;
  if (!index || !all) return <div className={classes.loading} aria-busy="true">Loading Battery…</div>;
  return <StudioView index={index} nodes={nodes} coverage={all} />;
}
