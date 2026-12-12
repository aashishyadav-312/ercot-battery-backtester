// `#/site?lat=&lon=` (the old site report address, still made by the map's site picker and by old links) opens the report of the
// nearest node that has one. The place is named on the report as "Nearest node to <place>, <distance> miles".
import { useEffect, useState } from 'react';
import { Anchor, Stack, Text } from '@mantine/core';
import { loadNodeIndex } from '../../v4/geo/load';
import { PageHeader } from '../../pages/RunHeader';
import { loadReportCodes, nearestWithReport } from './nearestReport';
import { reportHash } from './links';

/** The point and place name in a `#/site` address, or null when the point is missing or is not a number. */
export function readSite(hash: string): { lat: number; lon: number; place: string; durationH: number | null } | null {
  const q = new URLSearchParams(hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '');
  const lat = Number(q.get('lat')), lon = Number(q.get('lon'));
  if (!q.get('lat') || !q.get('lon') || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const place = q.get('place')?.trim() || `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
  const dur = Number(q.get('dur'));
  return { lat, lon, place: place.slice(0, 80), durationH: [1, 2, 4].includes(dur) ? dur : null };
}

export default function SiteRedirect({ go = (hash: string) => window.location.replace(hash) }: { go?: (hash: string) => void }) {
  const [state, setState] = useState<'finding' | 'none'>('finding');
  useEffect(() => {
    let live = true;
    const site = readSite(window.location.hash);
    if (!site) { setState('none'); return; }
    Promise.all([loadNodeIndex(), loadReportCodes()])
      .then(([index, codes]) => {
        if (!live) return;
        const hit = nearestWithReport(index, codes, site.lat, site.lon);
        if (!hit) { setState('none'); return; }
        go(reportHash(hit.code, { durationH: site.durationH, near: { place: site.place, miles: hit.miles } }));
      })
      .catch(() => live && setState('none'));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Stack gap="md" maw={720}>
      <PageHeader title="Node report">
        <Text size="lg" c="dimmed" role="status">
          {state === 'finding' ? 'Finding the nearest node…' : <>No node with a report could be found for this place. <Anchor href="#/nodes">Pick one on the Nodes map</Anchor>.</>}
        </Text>
      </PageHeader>
    </Stack>
  );
}
