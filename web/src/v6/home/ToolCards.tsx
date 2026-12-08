import { useRef } from 'react';
import type { HomeModel } from '../../data/home';
import { usd } from '../../data/format';
import { locName } from '../../data/site';
import type { IndexRun, NodesFile } from '../../data/types';
import { DayMini, HeatMini, MonthBarsMini, NodeBars } from './MiniCharts';
import { bestDayFor, dayLink, monthBars, runFileFor, toolLinks, topNodes } from './model';
import { useHeat, useNearScreen, useRunFile, useWalkthrough } from './useCardData';
import { TERMS } from '../../copy/terms';
import classes from './Home6.module.css';

const HUB = 'HB_HOUSTON';

function Frame({ title, line, caption, href, cta, tour, children }: { title: string; line: string; caption: string; href: string; cta: string; tour?: string; children: React.ReactNode }) {
  return (
    <li className={classes.tool} data-tour={tour} data-testid={`tool-${title.toLowerCase().replace(/\s+/g, '-')}`}>
      <h3 className={classes.toolTitle}>{title}</h3>
      <p className={classes.toolLine}>{line}</p>
      <div className={classes.toolChart}>{children}</div>
      <p className={classes.toolCaption}>{caption}</p>
      <a className={classes.toolLink} href={href}>{cta} <span aria-hidden="true">→</span></a>
    </li>
  );
}

const Waiting = ({ failed }: { failed?: boolean }) => (
  <p className={classes.toolWait} role="status">{failed ? 'The chart could not load. The tool still works.' : 'Loading…'}</p>
);

/**
 * "Pick a tool": four cards, each with one line and a small chart drawn from data. Atlas shows the top five nodes of the latest
 * year, Studio the monthly revenue of the default scenario, Day replay its best day, Markets the hour by month price map.
 */
export function ToolCards({ m, index, nodes }: { m: HomeModel; index: IndexRun[]; nodes: NodesFile }) {
  const ref = useRef<HTMLUListElement>(null);
  const near = useNearScreen(ref);
  const links = toolLinks(m, index, HUB);
  const where = `${locName(HUB)} · ${m.year} · ${m.durationH}-hour`;

  const run = useRunFile(near, runFileFor(index, m, HUB));
  const walk = useWalkthrough(near);
  const heat = useHeat(near, HUB, m.year);
  const day = walk.status === 'ready' ? bestDayFor(walk.value, m, HUB) : null;
  const top = topNodes(nodes, 5);

  return (
    <ul className={classes.tools} ref={ref} aria-label="The four tools">
      <Frame title="Atlas" line="Every node on a map. Find where the money was." caption={`Top 5 nodes of ${m.year}, ${usd(top[0]?.rev, 0)} to ${usd(top.at(-1)?.rev, 0)} ${TERMS.revenueUnit.label}`} href={links.atlas} cta="Open Atlas">
        <NodeBars nodes={top} />
      </Frame>
      <Frame title="Studio" line="Run your own battery at any node. Slide a number, see the answer." caption={`${where} battery, revenue by month, $/kW`} href={links.studio} cta="Open Studio" tour="card-studio">
        {run.status === 'ready' ? <MonthBarsMini values={monthBars(run.value)} /> : <Waiting failed={run.status === 'error'} />}
      </Frame>
      <Frame
        title="Day replay" line="Watch one day: prices, charge, discharge."
        caption={day ? `${where} battery, best day, ${day.date}` : 'Pick any day of the year and play it'}
        href={day ? dayLink(m, index, day.date, HUB) : links.day} cta="Open Day replay" tour="card-day"
      >
        {day ? <DayMini day={day} /> : <Waiting failed={walk.status === 'error' || walk.status === 'ready'} />}
      </Frame>
      <Frame title="Markets" line="The prices themselves, by hour and month." caption={`${locName(HUB)} · ${m.year} · average real-time price, darker is dearer`} href={links.markets} cta="Open Markets">
        {heat.status === 'ready' ? <HeatMini m={heat.value} /> : <Waiting failed={heat.status === 'error'} />}
      </Frame>
    </ul>
  );
}
