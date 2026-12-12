// "Get this on Monday": the email sign-up, on the watchlist page and at the end of every node report (v9 Step 3).
// Who it is for: someone who watches a few nodes and does not want to remember to look. What they get, how often, how to stop,
// and where the address goes are all on the box. The form posts straight to Buttondown (no server of ours); a watchlist, if there
// is one, goes along as subscriber metadata so the email can link to it, and the visitor can leave it out.
import { useId, useState } from 'react';
import { Button } from '@mantine/core';
import { DATA_URL } from '../../v7/data/live';
import { watchHash } from '../watch/address';
import { count } from '../watch/count';
import { useWatch } from '../watch/store';
import { FEED_PATH, SUBSCRIBE_URL, WATCH_FIELD } from './config';
import classes from './Brief.module.css';

/** `n=A,B&a=X` from the watchlist, or '' when it is empty. */
export function watchQuery(s: { nodes: string[]; assets: string[] }): string {
  const h = watchHash(s);
  const i = h.indexOf('?');
  return i < 0 ? '' : h.slice(i + 1);
}

export function SubscribeBox({ where }: { where: 'watch' | 'report' }) {
  const { state } = useWatch();
  const query = watchQuery(state);
  const itemCount = state.nodes.length + state.assets.length;
  const [include, setInclude] = useState(true);
  const id = useId();
  const emailId = `${id}-email`;
  const feed = `${DATA_URL}${FEED_PATH}`;
  return (
    <section className={classes.box} aria-labelledby={`${id}-h`} data-testid="subscribe-box" data-where={where}>
      <div className={classes.copy}>
        <span className={classes.lab}>The Monday email</span>
        <h2 id={`${id}-h`} className={classes.h2}>Get what changed, every Monday</h2>
        <p className={classes.p}>
          One short email a week: the biggest movers, new batteries in the queue, the fleet leaders, and a link to your watchlist. Stop any time with the link at the bottom of every email.
        </p>
      </div>
      <form
        className={classes.form} action={SUBSCRIBE_URL} method="post" target="_blank"
        onSubmit={() => count('brief-subscribe')} data-testid="subscribe-form"
      >
        <label className={classes.label} htmlFor={emailId}>Email address</label>
        <div className={classes.row}>
          <input
            id={emailId} className={classes.input} type="email" name="email" required autoComplete="email" inputMode="email"
            placeholder="you@company.com" data-testid="subscribe-email"
          />
          <Button type="submit" size="md" radius="xl" data-testid="subscribe-submit">Send me the email</Button>
        </div>
        <input type="hidden" name="embed" value="1" />
        {query && include && <input type="hidden" name={WATCH_FIELD} value={query} data-testid="subscribe-watch" />}
        {query && (
          <label className={classes.check}>
            <input type="checkbox" checked={include} onChange={(e) => setInclude(e.target.checked)} data-testid="subscribe-include" />
            <span>Link my watchlist ({itemCount} {itemCount === 1 ? 'item' : 'items'}) in the email</span>
          </label>
        )}
        <p className={classes.fine}>
          Your address goes to Buttondown, which keeps the list and sends the email. This site does not store it. Buttondown asks you to confirm in a new tab, then emails you once to check it is you.
          Prefer a feed reader? <a href={feed} className={classes.link}>Follow the weekly Atom feed</a>.
        </p>
      </form>
    </section>
  );
}
