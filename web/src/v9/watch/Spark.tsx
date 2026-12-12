import { usd } from '../../data/format';
import { sparkPoints } from '../../v7/home/topNodes';
import classes from './Watch.module.css';

/** The last weeks of a node's 2 h spread. Two to five points, oldest first; the last one is marked. */
export function Spark({ values, label }: { values: readonly number[] | null; label: string }) {
  if (!values || values.length < 2) return <span className={classes.none} aria-label={`${label}: not available`}>–</span>;
  const W = 96, H = 34;
  const { points } = sparkPoints(values, W, H);
  const last = points.split(' ').at(-1)!.split(',');
  return (
    <svg className={classes.spark} width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: ${values.length} weeks, from ${usd(values[0], 2)} to ${usd(values[values.length - 1], 2)} per MWh`}>
      <polyline points={points} className={classes.line} pathLength={1} />
      <circle cx={last[0]} cy={last[1]} r="3" className={classes.dot} />
    </svg>
  );
}
