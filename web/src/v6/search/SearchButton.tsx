import { openSearch } from './events';
import classes from './Search.module.css';

/** A magnifying glass, drawn like the icons in components/Icons.tsx. */
export function IconSearch() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </svg>
  );
}

/** The header's search button. Opens the same panel as `/` and Ctrl or Cmd + K. */
export function SearchButton() {
  return (
    <button type="button" className={classes.button} onClick={openSearch} aria-label="Search" aria-keyshortcuts="/ Control+K Meta+K" title="Search places and pages (press /)" data-tour="search">
      <IconSearch />
    </button>
  );
}
