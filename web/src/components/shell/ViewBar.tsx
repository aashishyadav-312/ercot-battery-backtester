import type { ReactNode } from 'react';
import { tabsFor, type Page, type Tab } from '../../shell/route';
import { ScenarioLink } from '../../v6/scenario/ScenarioLink';
import classes from './ViewBar.module.css';

/**
 * Sub-navigation for a tab with more than one view (Studio, Markets, Learn). Hidden for single-view tabs.
 * Every link carries the whole scenario. `children` carries the scenario selectors on the pages that still use them.
 */
export function ViewBar({ tab, page, children }: { tab: Tab; page: Page; children?: ReactNode }) {
  const { label, views } = tabsFor().find((t) => t.tab === tab)!;
  if (views.length < 2 && !children) return null;
  return (
    <div className={classes.bar}>
      {views.length > 1 && (
        <nav className={classes.views} aria-label={`${label} pages`}>
          {views.map((v) => (
            <ScenarioLink key={v.page} page={v.page} className={classes.view} aria-current={v.page === page ? 'page' : undefined}>{v.label}</ScenarioLink>
          ))}
        </nav>
      )}
      {children}
    </div>
  );
}
