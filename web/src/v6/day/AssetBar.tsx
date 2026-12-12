// The strip above a Day replay that has `asset=<ID>`: which battery is being replayed and how the optimal schedule was set up.
// It replaces the scenario bar, because changing the node, size or length would no longer be that battery.
import { Anchor } from '@mantine/core';
import { num } from '../../data/format';
import type { AssetFile } from '../../v8/fleet/assetData';
import { assetDuration, OPPORTUNITY_RTE_PCT } from '../../v8/fleet/assetModel';
import { hashQuery } from '../scenario/scenario';
import classes from './Day.module.css';

/** The same day without the battery: `asset` dropped from the address, everything else kept. */
export function plainHash(hash: string): string {
  const i = hash.indexOf('?');
  if (i < 0) return hash;
  const q = new URLSearchParams(hashQuery(hash));
  q.delete('asset');
  return `${hash.slice(0, i)}?${q}`;
}

export function AssetBar({ asset, node }: { asset: AssetFile; node: string }) {
  const { durationH } = assetDuration(asset);
  return (
    <p className={classes.lede} data-testid="asset-bar">
      Replaying <b>{asset.name}</b> at node {node}: {num(asset.mw, asset.mw % 1 ? 1 : 0)} MW, {num(durationH, durationH % 1 ? 2 : 0)} h. The dashed lines are what it did,
      from ERCOT&apos;s public disclosure; the bars are the best it could have done with perfect foresight ({OPPORTUNITY_RTE_PCT}% round trip, no wear).{' '}
      <Anchor href={`#/fleet/asset?id=${encodeURIComponent(asset.id)}`}>Back to {asset.name}</Anchor>{' · '}
      <Anchor href={plainHash(window.location.hash)} data-testid="asset-plain">Replay this node without the battery</Anchor>
    </p>
  );
}
