// The map of batteries around a node: the Nodes map's projection, zoomed to the node, with a ring at the radius.
// Operating units are filled, planned are hollow, queue projects are dashed. A queue project the file places at its county centre says so.
import { project } from '../../data/home';
import type { Place } from '../../v4/geo/types';
import type { NearbyUnit } from '../assets/nearby';
import { MARK, citiesInView, ringEllipse, spreadMarks, unitRadius, viewBox, viewFor } from './mapGeom';
import classes from './Report.module.css';

interface Props {
  code: string;
  lat: number;
  lon: number;
  miles: number;
  /** Units inside the ring. */
  units: readonly NearbyUnit[];
  outline: string | null;
  places: readonly Place[] | null;
}

const KIND_LABEL = { operating: 'operating', planned: 'planned', queue: 'in the queue' } as const;

export function NearbyMap({ code, lat, lon, miles, units, outline, places }: Props) {
  const view = viewFor(lat, lon, miles);
  const ring = ringEllipse(lat, lon, miles);
  const cities = places ? citiesInView(places, view) : [];
  const counts = (['operating', 'planned', 'queue'] as const).map((s) => `${units.filter((u) => u.status === s).length} ${KIND_LABEL[s]}`).join(', ');
  // Biggest first, so a small mark is never hidden under a big one.
  const sorted = [...units].sort((a, b) => b.mw - a.mw);
  const spots = spreadMarks(sorted.map((u) => { const [x, y] = project(u.lon, u.lat); return { x, y }; }));
  return (
    <svg className={classes.map} viewBox={viewBox(view)} role="img" aria-label={`${code} and the batteries within ${miles} miles: ${counts}. The table beside the map lists them.`} data-testid="nearby-map">
      {outline && <path d={outline} className={classes.land} />}
      <ellipse cx={ring.cx} cy={ring.cy} rx={ring.rx} ry={ring.ry} className={classes.ring} />
      <text x={ring.cx} y={ring.cy - ring.ry - MARK.ringLabelGap} textAnchor="middle" className={classes.mapNote}>{miles} miles</text>
      {cities.map((c) => (
        <g key={c.name} aria-hidden="true">
          <rect x={c.x - MARK.cityHalf} y={c.y - MARK.cityHalf} width={MARK.cityHalf * 2} height={MARK.cityHalf * 2} className={classes.city} />
          <text x={c.x + MARK.cityLabelDx} y={c.y + MARK.cityLabelDy} className={classes.cityLabel}>{c.name}</text>
        </g>
      ))}
      <g aria-hidden="true">
        {sorted.map((u, i) => <UnitMark key={`${u.status}-${u.name}-${i}`} u={u} at={spots[i]} />)}
      </g>
      <g aria-hidden="true">
        <circle cx={ring.cx} cy={ring.cy} r={MARK.pulseR} className={classes.pulse} />
        <circle cx={ring.cx} cy={ring.cy} r={MARK.nodeR} className={classes.nodeDot} />
        <text x={ring.cx + MARK.nodeLabelDx} y={ring.cy + MARK.nodeLabelDy} className={classes.nodeLabel}>{code}</text>
      </g>
    </svg>
  );
}

function UnitMark({ u, at }: { u: NearbyUnit; at: [number, number] }) {
  const [x, y] = at;
  const r = unitRadius(u.mw);
  return (
    <circle cx={x} cy={y} r={r} className={classes.unit} data-status={u.status} data-approx={u.approx ? '' : undefined}>
      <title>{`${u.name}: ${Math.round(u.mw)} MW, ${KIND_LABEL[u.status]}${u.approx ? ', approximate location (county centre)' : ''}`}</title>
    </circle>
  );
}
