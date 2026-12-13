import type { IndexRun, Selection } from '../../data/types';
import { dataThrough, SITE } from '../../data/site';
import { fmtDate } from '../../data/format';
import { DataThrough } from '../../v7/ui/DataThrough';
import { useMeta } from '../../v7/data/live';
import { buildHash } from '../../shell/route';
import { requestTour } from '../tour/steps';
import { BookCall } from '../../v6/contact/BookCall';
import classes from './Footer.module.css';

/** Disclaimer, who built it, the data cut-off and where to report problems. Shown under every page. */
export function Footer({ index, sel }: { index: IndexRun[] | null; sel: Selection }) {
  const d = index ? dataThrough(index) : null;
  const meta = useMeta();
  const split = d && d.hubs && d.nodes && d.hubs !== d.nodes;
  return (
    <footer className={classes.footer}>
      <div className={classes.inner}>
        <p className={classes.lead}>
          Backtest of a price-taking battery on ERCOT public prices, with figures per kW of power capacity. A study of the past, not a forecast or investment advice.
        </p>
        <p className={classes.small}>
          <DataThrough through={meta ? undefined : d?.all} />{' '}
          {/* V7: reports, the map, Home and Battery all reach the shared data's date; only Market > Track record (revenue by year) still reads the detailed hub runs. */}
          {meta ? d?.hubs && d.hubs < meta.through.prices && <span>Revenue by year uses hub runs through {fmtDate(d.hubs)}. </span>
            : d && split && <span>Battery runs: hubs through {fmtDate(d.hubs!)}, resource nodes through {fmtDate(d.nodes!)}. </span>}
          Built by <b>{SITE.author}</b>, {SITE.role}.{' '}
          <a href={SITE.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn</a> ·{' '}
          <a href={`mailto:${SITE.email}`}>{SITE.email}</a> ·{' '}
          <a href={SITE.feedback}>Report an issue</a> ·{' '}
          <a href={`${buildHash('learn', sel)}&s=about`}>About the author</a> ·{' '}
          <button type="button" className={classes.link} onClick={requestTour}>Take the tour</button> ·{' '}
          <BookCall variant="text" />
        </p>
        <p className={classes.small}>
          An independent project, not affiliated with ERCOT or any company. Prices are ERCOT public data. Results are illustrative models.
        </p>
      </div>
    </footer>
  );
}
