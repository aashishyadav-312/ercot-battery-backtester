import { useEffect, useId, useRef, useState } from 'react';
import { tabsFor, type Tab } from '../../shell/route';
import { ScenarioLink } from '../../v6/scenario/ScenarioLink';
import classes from './HelpMenu.module.css';

/** What each Help page is for, in a few words. */
const NOTE: Record<string, string> = { learn: 'How to read the site', method: 'How the numbers are made', glossary: 'Every term, defined' };

/**
 * The Help menu in the header: Guide, Method and Glossary, the pages the old Learn tab held (their `#/learn...` addresses are unchanged).
 * A disclosure button, not an ARIA menu: the items are ordinary links. Esc closes it and returns focus to the button; so does a click outside or a link.
 */
export function HelpMenu({ active }: { active: Tab }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const help = tabsFor().find((t) => t.help)!;
  const views = help.views.filter((v) => !v.hidden);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    const close = () => setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    window.addEventListener('hashchange', close);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); window.removeEventListener('hashchange', close); };
  }, [open]);

  return (
    <div className={classes.root} ref={root} onBlur={(e) => { if (open && !e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false); }}>
      <button
        ref={button} type="button" className={classes.button} data-tour="help-menu" aria-label="Help" aria-expanded={open} aria-controls={id}
        aria-current={active === help.tab ? 'page' : undefined} onClick={() => setOpen((o) => !o)}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2 1-1.2 1.9M12 17h.01" />
        </svg>
        <span className={classes.label}>Help</span>
      </button>
      {open && (
        <ul id={id} className={classes.panel} aria-label="Help pages">
          {views.map((v) => (
            <li key={v.page}>
              <ScenarioLink page={v.page} className={classes.item} aria-current={undefined} onClick={() => setOpen(false)}>
                <span className={classes.name}>{v.label}</span>
                <span className={classes.note}>{NOTE[v.page]}</span>
              </ScenarioLink>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
