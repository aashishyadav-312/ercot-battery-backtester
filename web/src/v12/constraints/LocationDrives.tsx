// Under the constraints: the page's location, with the constraints associated with its basis, right above the basis charts. A hub or a
// load zone is what basis is measured against, so it has nothing to show and nothing is drawn.
import { useGeo } from '../../v7/report/hooks';
import { WhatDrives } from './WhatDrives';

export const isPricedNode = (code: string): boolean => !!code && !code.startsWith('HB_') && !code.startsWith('LZ_');

export function LocationDrives({ code }: { code: string; year?: number }) {
  const geo = useGeo(isPricedNode(code));
  if (!isPricedNode(code)) return null;
  return <WhatDrives code={code} kind="node" hub={geo.nodeIndex?.[code]?.hub ?? null} />;
}
