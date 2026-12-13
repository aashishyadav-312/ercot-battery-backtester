// The tiles: what curtailment looks like at this node (range across the years on file), and the battery that covers it.
import { num, usd } from '../../data/format';
import type { Sized } from './model';
import classes from './LargeLoad.module.css';

const mUsd = (v: number): string => `$${num(v / 1_000_000, v >= 10_000_000 ? 0 : 1)}M`;

function Tile({ label, value, unit, hint, accent, id }: { label: string; value: string; unit?: string; hint?: string; accent?: boolean; id: string }) {
  return (
    <div className={classes.tile} data-testid={`tile-${id}`}>
      <span className={classes.lab}>{label}</span>
      <span className={classes.tileValue} data-accent={accent || undefined}>{value}</span>
      {unit && <span className={classes.tileUnit}>{unit}</span>}
      {hint && <span className={classes.tileHint}>{hint}</span>}
    </div>
  );
}

const range = (min: number, max: number, d = 0): string => (Math.round(min * 10 ** d) === Math.round(max * 10 ** d) ? num(min, d) : `${num(min, d)} to ${num(max, d)}`);

export function Tiles({ sized, year }: { sized: Sized; year: number | null }) {
  const { summary, size, coverH } = sized;
  const picked = sized.years.find((y) => y.year === year);
  const yearsOnFile = `${summary.years} years on file`;
  const binding = size.energyBinding === 'backup' ? 'Set by the backup hours' : size.energyBinding === 'curtailment' ? 'Set by the longest events it must cover' : 'Nothing to cover';
  return (
    <>
      <div className={classes.tiles} data-testid="tiles-curtail">
        <Tile id="hours" label="Curtailed hours a year" value={range(summary.hours.min, summary.hours.max)} unit="hours, lowest to highest year" hint={picked ? `${num(picked.curtail.curtailedHours)} in ${picked.year}. ${yearsOnFile}.` : yearsOnFile} />
        <Tile id="events" label="Events a year" value={range(summary.events.min, summary.events.max)} unit="runs of curtailed hours" hint="Gaps of an hour or less join one event." />
        <Tile id="longest" label="Longest event" value={num(summary.longestEventH, 1)} unit="hours, any year on file" hint={coverH > 0 ? `${num(coverH, 1)} h covers the share of events you chose.` : undefined} />
        <Tile id="short" label="Energy short a year" value={range(summary.energyShortMwh.min, summary.energyShortMwh.max)} unit="MWh the grid could not deliver" hint="Load less firm grid, over the curtailed hours." />
      </div>
      <div className={classes.tiles} data-testid="tiles-battery">
        <Tile id="power" label="Battery power" value={num(size.mw)} unit="MW" accent hint={size.powerBinding === 'backup' ? 'Set by the backup share of load.' : 'Load less firm grid.'} />
        <Tile id="energy" label="Battery energy" value={num(size.mwh)} unit="MWh usable" accent hint={`${binding}. ${num(size.hoursAtFullPower, 1)} h at full power.`} />
        <Tile id="cost" label="Installed cost" value={`${mUsd(size.costUsd.low)} to ${mUsd(size.costUsd.high)}`} unit="range, config cost per kWh" hint="Assumption: derived, not an ERCOT quote." />
        <Tile id="cost-per-mw" label="Cost per MW covered" value={size.curtailedMw > 0 ? `${usd(size.costUsd.mid / size.curtailedMw, 0)}` : '–'} unit="at the middle of the range" hint="Installed, before any earnings." />
      </div>
    </>
  );
}
