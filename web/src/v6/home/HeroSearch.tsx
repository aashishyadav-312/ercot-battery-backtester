import { openSearch } from '../search/events';
import { IconSearch } from '../search/SearchButton';
import classes from './Home6.module.css';

/** The words in the hero's search box. */
export const HERO_SEARCH_PLACEHOLDER = 'Search a county, city, node or lat, lon';

/**
 * The hero's main action. It looks like a search box and opens the global search panel (the same one "/" and Ctrl or Cmd + K open),
 * so there is one search on the site, with one set of results.
 */
export function HeroSearch() {
  return (
    <div className={classes.heroSearch} data-testid="hero-search" data-tour="hero-search">
      <button type="button" className={classes.searchBox} onClick={openSearch} aria-label={HERO_SEARCH_PLACEHOLDER} aria-haspopup="dialog" aria-keyshortcuts="/ Control+K Meta+K">
        <IconSearch />
        <span className={classes.searchText}>{HERO_SEARCH_PLACEHOLDER}</span>
        <kbd className={classes.key} aria-hidden="true">/</kbd>
      </button>
    </div>
  );
}
