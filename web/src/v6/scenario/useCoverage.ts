// First and last day with prices for every location-year: the built-in files, then the node files when they exist. Shared by
// Economics and the scenario bar, so both read the same days. Light on purpose: no solver code comes with it.
import { useEffect, useState } from 'react';
import { loadPriceIndex } from '../../data/loader';
import type { Coverage } from '../../custom/params';
import { loadNodesIndex } from '../prices';
import { buildCoverage } from '../studio/model';

/** Coverage for every location-year; null while loading. */
export function useCoverage(): Coverage[] | null {
  const [cov, setCov] = useState<Coverage[] | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([loadPriceIndex(), loadNodesIndex().catch(() => null)])
      .then(([p, n]) => live && setCov(buildCoverage(p, n)))
      .catch(() => live && setCov([]));
    return () => { live = false; };
  }, []);
  return cov;
}
