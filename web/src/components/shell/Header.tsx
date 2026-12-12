import { navTabs, type Tab } from '../../shell/route';
import type { Scheme } from '../../shell/scheme';
import { IconMoon, IconSun } from '../Icons';
import { BookCall } from '../../v6/contact/BookCall';
import { ScenarioLink } from '../../v6/scenario/ScenarioLink';
import { SearchButton } from '../../v6/search/SearchButton';
import { HelpMenu } from './HelpMenu';
import { WatchStar } from '../../v9/watch/WatchStar';
import { IS_PREVIEW } from '../../v6/config/preview';
import classes from './Header.module.css';

function Logo() {
  return (
    <svg className={classes.logo} width="28" height="28" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="15" fill="#171A1D" />
      <path d="M41 20.1 A15.5 15.5 0 1 0 31 47.5 H47" fill="none" stroke="#F2A93B" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="52" cy="47.5" r="4" fill="#5FD6A4" />
    </svg>
  );
}

interface Props {
  /** The marked tab; null on a page that has none (the watchlist). */
  active: Tab | null;
  scheme: Scheme;
  onToggleScheme: () => void;
}

/** Brand, the five tabs, search, Book a call, the Help menu and the theme toggle. Tabs are real links that carry the scenario; the current one carries aria-current. */
export function Header({ active, scheme, onToggleScheme }: Props) {
  const next = scheme === 'dark' ? 'light' : 'dark';
  return (
    <header className={classes.header}>
      <div className={classes.inner}>
        <ScenarioLink page="home" className={classes.brand} aria-label="Chargeline, home">
          <Logo />
          <span className={classes.name}>Chargeline</span>
          {IS_PREVIEW && <span className={classes.preview} title="A preview of the next version. The live site is unchanged.">Preview</span>}
        </ScenarioLink>
        <nav className={classes.nav} aria-label="Primary">
          {navTabs().map(({ tab, label, views }) => (
            <ScenarioLink key={tab} page={views[0].page} className={classes.tab} data-tour={`tab-${tab}`} aria-current={active === tab ? 'page' : undefined}>
              {label}
            </ScenarioLink>
          ))}
        </nav>
        <div className={classes.actions}>
          <WatchStar />
          <SearchButton />
          <BookCall compact />
          <HelpMenu active={active ?? 'home'} />
          <button type="button" className={classes.toggle} onClick={onToggleScheme} aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`}>
            {scheme === 'dark' ? <IconSun /> : <IconMoon />}
          </button>
        </div>
      </div>
    </header>
  );
}
