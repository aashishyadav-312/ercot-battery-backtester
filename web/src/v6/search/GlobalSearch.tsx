import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Modal } from '@mantine/core';
import { loadCountyIndex, loadPlaces } from '../../v4/geo/load';
import { useCatalog } from '../scenario/catalog';
import { hashQuery } from '../scenario/scenario';
import { buildSearchIndex, runSearch, suggestedPages, type SearchResult } from './search';
import { onSearchOpen } from './events';
import { IconSearch } from './SearchButton';
import classes from './Search.module.css';

let placeIndex: Promise<ReturnType<typeof buildSearchIndex> | null> | null = null;
/** Counties and cities, the same files and matching as the Atlas place search. Loaded when the panel first opens; null if they cannot be read. */
function loadPlaceIndex() {
  placeIndex ??= Promise.all([loadCountyIndex(), loadPlaces()]).then(([counties, places]) => buildSearchIndex(counties, places)).catch(() => null);
  return placeIndex;
}

/** True when the key press came from a place where typing is meant for the page, so "/" must not open the panel. */
export function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName);
}

/** Does this key press open the search? "/" outside a text field, or Ctrl or Cmd + K anywhere. */
export function opensSearch(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'target'>): boolean {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') return true;
  return e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isTypingTarget(e.target);
}

/**
 * The global search panel. Opens with "/" or Ctrl or Cmd + K from any page, and from the header button. Esc closes, the arrow keys
 * move between results and Enter runs the first action of the chosen one; the other actions of a result are links beside it.
 */
export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const [places, setPlaces] = useState<Awaited<typeof placeIndex>>(null);
  const catalog = useCatalog(open);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!opensSearch(e)) return;
      e.preventDefault();
      setOpen(true);
    };
    window.addEventListener('keydown', key);
    const off = onSearchOpen(() => setOpen(true));
    return () => { window.removeEventListener('keydown', key); off(); };
  }, []);

  useEffect(() => {
    if (!open) return;
    let live = true;
    void loadPlaceIndex().then((p) => live && setPlaces(p));
    return () => { live = false; };
  }, [open]);

  const scenario = open ? hashQuery(window.location.hash) : '';
  const results: SearchResult[] = useMemo(() => {
    if (!text.trim()) return suggestedPages();
    return runSearch(text, { locations: catalog ?? [], places }, scenario);
  }, [text, catalog, places, scenario]);
  const picked = Math.min(active, Math.max(0, results.length - 1));

  const close = () => { setOpen(false); setText(''); setActive(0); };
  const run = (r: SearchResult | undefined) => {
    const href = r?.actions[0]?.href;
    if (!href) return;
    window.location.hash = href;
    close();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((picked + 1) % Math.max(1, results.length)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((picked - 1 + results.length) % Math.max(1, results.length)); }
    else if (e.key === 'Enter') { e.preventDefault(); run(results[picked]); }
  };

  let lastGroup = '';
  return (
    // The parts are spelled out so the name sits on the dialog itself (Modal puts aria-label on a plain div around it).
    <Modal.Root
      opened={open} onClose={close} size="lg" padding="md" radius="lg" yOffset="12vh" trapFocus returnFocus
      transitionProps={{ transition: 'fade', duration: 120 }} onEnterTransitionEnd={() => input.current?.focus()}
    >
      <Modal.Overlay />
      <Modal.Content radius="lg" aria-label="Search places and pages">
        <Modal.Body>
          <div className={classes.field}>
            <IconSearch />
            <input
              ref={input} className={classes.input} type="text" value={text} data-autofocus autoComplete="off" spellCheck={false}
              placeholder="Node, hub, county, city, or lat, lon" aria-label="Search"
              role="combobox" aria-expanded aria-controls={listId} aria-activedescendant={results[picked] ? `${listId}-${picked}` : undefined} aria-autocomplete="list"
              onChange={(e) => { setText(e.currentTarget.value); setActive(0); }} onKeyDown={onKey}
            />
          </div>
          <ul id={listId} role="listbox" aria-label="Results" className={classes.list}>
            {results.map((r, i) => {
              const head = r.group !== lastGroup ? r.group : null;
              lastGroup = r.group;
              return (
                <li key={r.id} role="presentation">
                  {head && <div className={classes.group} role="presentation">{text.trim() ? head : 'Go to'}</div>}
                  <div id={`${listId}-${i}`} role="option" aria-selected={i === picked} className={classes.row} onMouseMove={() => setActive(i)}>
                    <div className={classes.main}>
                      <div className={classes.label}>{r.label}</div>
                      <div className={classes.sub}>{r.sub}</div>
                    </div>
                    <div className={classes.actions}>
                      {r.actions.map((a, k) => (
                        <a key={a.label} className={classes.action} data-default={k === 0} href={a.href} onClick={close}>{a.label}</a>
                      ))}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          {text.trim() !== '' && results.length === 0 && <div className={classes.empty}>No match. Try a node code, a county, a city, or "30.2, -97.7".</div>}
          <div className={classes.hint}>Enter runs the first action. Esc closes.</div>
        </Modal.Body>
      </Modal.Content>
    </Modal.Root>
  );
}
