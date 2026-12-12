import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useApp } from '../state';
import { loadPriceIndex } from '../data/loader';
import type { Coverage } from '../custom/params';
import { V4 } from '../v4/flag';
import { isDcHash } from '../v4/dc/dcForm';
import { ModeSwitch } from '../v4/dc/ModeSwitch';
import { loadNodesIndex } from '../v6/prices';
import { StudioView } from '../v6/studio/StudioView';
import { buildCoverage } from '../v6/studio/model';
import classes from './Studio.module.css';

// Data Center mode (v4 Step 7) loads only when someone opens it, behind the V4 flag.
const DataCenterView = lazy(() => import('../v4/dc/DataCenter'));

/** Battery | Data Center. The battery view is the v6 Studio (src/v6/studio): any location, solved live on the worker pool. */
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
  const builtIn = useMemo<Coverage[] | null>(() => (prices ? buildCoverage(prices, null) : null), [prices]);
  const dc = useDcMode();
  if (error) return <p className={classes.lede}>Could not load the price files: {error}</p>;
  if (!index || !all || !builtIn) return <div className={classes.loading} aria-busy="true">Loading Battery…</div>;
  if (dc) {
    return (
      <Suspense fallback={<div className={classes.loading} aria-busy="true">Loading Data Center mode…</div>}>
        <DataCenterView coverage={builtIn} top={<ModeSwitch mode="dc" />} />
      </Suspense>
    );
  }
  return <StudioView index={index} nodes={nodes} coverage={all} top={V4 ? <ModeSwitch mode="battery" /> : undefined} />;
}

/** True while the address is a Data Center mode link (`#/battery?mode=dc...`) and V4 is on. */
function useDcMode(): boolean {
  const [dc, setDc] = useState(() => V4 && isDcHash(window.location.hash));
  useEffect(() => {
    if (!V4) return;
    const on = () => setDc(isDcHash(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return dc;
}
