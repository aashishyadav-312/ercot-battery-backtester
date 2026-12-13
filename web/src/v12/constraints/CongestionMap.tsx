// The Texas map: nodes associated with the chosen constraint glow in proportion to what the constraint adds to their basis, and the glow
// brightens and fades with how much the constraint bound in the month on screen. Orange marks nodes that earned above their hub when it
// bound, blue below. The nodes are named in the list beside the map, so the picture is never the only source. Same projection as the Nodes map.
import { useMemo } from 'react';
import { project } from '../../data/home';
import type { NodeIndex } from '../../v4/geo/types';
import { MAP } from './config';
import type { NodesFile } from './model';
import { nodesFor } from './model';
import classes from './Constraints.module.css';

interface Props {
  outline: string | null;
  nodeIndex: NodeIndex | null;
  nodes: NodesFile | null;
  constraint: string;
  /** 0 to 1: how strongly the constraint bound in the month on screen. */
  strength: number;
  label: string;
}

export function CongestionMap({ outline, nodeIndex, nodes, constraint, strength, label }: Props) {
  const marks = useMemo(() => {
    if (!nodes || !nodeIndex) return { lit: [], faint: [] };
    const mine = nodesFor(nodes, constraint);
    const own = new Set(mine.map((m) => m.code));
    const peak = Math.max(...mine.map((m) => Math.abs(m.contribution)), 0) || 1;
    const lit = mine.flatMap((m) => {
      const at = nodeIndex[m.code];
      if (!at) return [];
      const [x, y] = project(at.lon, at.lat);
      const r = MAP.minGlowR + (MAP.maxGlowR - MAP.minGlowR) * Math.sqrt(Math.abs(m.contribution) / peak);
      return [{ code: m.code, x, y, r, up: m.contribution >= 0 }];
    });
    const faint = Object.keys(nodes.nodes).flatMap((code) => {
      const at = nodeIndex[code];
      if (own.has(code) || !at) return [];
      const [x, y] = project(at.lon, at.lat);
      return [{ code, x, y }];
    });
    return { lit, faint };
  }, [nodes, nodeIndex, constraint]);
  const alpha = MAP.floorAlpha + (1 - MAP.floorAlpha) * Math.min(1, Math.max(0, strength));
  return (
    <svg className={classes.map} viewBox="0 0 560 540" role="img" aria-label={label} data-testid="congestion-map" data-strength={strength}>
      {outline && <path d={outline} className={classes.land} />}
      <g aria-hidden="true">
        {marks.faint.map((m) => <circle key={m.code} cx={m.x} cy={m.y} r={MAP.dotR / 2} className={classes.faintDot} />)}
      </g>
      <g aria-hidden="true">
        {marks.lit.map((m) => (
          <g key={m.code} data-testid="map-node" data-code={m.code}>
            <circle cx={m.x} cy={m.y} r={m.r} className={classes.glow} data-up={m.up || undefined} style={{ opacity: alpha }} />
            <circle cx={m.x} cy={m.y} r={MAP.dotR} className={classes.core} data-up={m.up || undefined}><title>{m.code}</title></circle>
          </g>
        ))}
      </g>
    </svg>
  );
}
