// The header star (v9 Step 2): how many nodes and batteries are watched, and a link to the watchlist.
import { useWatch, watchCount } from './store';
import { StarIcon } from './StarIcon';
import classes from './Watch.module.css';

export function WatchStar() {
  const { state } = useWatch();
  const n = watchCount(state);
  return (
    <a href="#/watch" className={classes.star} aria-label={n ? `Watchlist, ${n} watched` : 'Watchlist, nothing watched yet'} title="Your watchlist" data-testid="watch-star" data-tour="header-watch">
      <StarIcon filled={n > 0} />
      {n > 0 && <span className={classes.starCount} data-testid="watch-count">{n > 99 ? '99+' : n}</span>}
    </a>
  );
}
