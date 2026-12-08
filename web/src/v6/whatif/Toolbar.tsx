// Add to compare, Save, and the Saved menu (v6 Step 8): a row above the results.
import { useEffect, useRef, useState } from 'react';
import { MAX_COMPARE, cannotAdd } from '../compare/model';
import type { CompareEntry } from '../scenario/scenario';
import type { CustomForm } from '../../custom/params';
import { SAVED_MAX, addSaved, loadSaved, removeSaved, storeSaved, type Saved } from './saved';
import classes from '../../pages/Studio.module.css';
import mine from './WhatIf.module.css';

interface Props {
  form: CustomForm;
  cmp: CompareEntry[];
  /** The scenario query now in the address, for Save. */
  query: string;
  onAdd: () => void;
  /** Open a saved scenario: the whole query replaces the address. */
  onLoad: (query: string) => void;
}

export function Toolbar({ form, cmp, query, onAdd, onLoad }: Props) {
  const [saved, setSaved] = useState<Saved[]>(() => loadSaved());
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const why = cannotAdd(cmp, form);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  const save = () => {
    const next = addSaved(saved, query);
    setSaved(next);
    setNote(storeSaved(next) ? `Saved. ${next.length} of ${SAVED_MAX}.` : 'Could not save: this browser is not allowing storage.');
  };
  const del = (id: string) => {
    const next = removeSaved(saved, id);
    setSaved(next);
    storeSaved(next);
  };

  return (
    <div className={mine.toolbar} role="group" aria-label="Compare and saved scenarios" data-testid="toolbar">
      <button type="button" className={classes.secondary} onClick={onAdd} disabled={!!why} aria-describedby={why ? 'cmp-why' : undefined} data-testid="add-compare">
        Add to compare ({cmp.length} of {MAX_COMPARE})
      </button>
      <button type="button" className={classes.secondary} onClick={save} data-testid="save-scenario">Save</button>
      <div className={mine.menuWrap} ref={wrap}>
        <button type="button" className={classes.secondary} aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((o) => !o)} data-testid="saved-menu">
          Saved ({saved.length})
        </button>
        {open && (
          <div className={mine.menu} data-testid="saved-list">
            {saved.length === 0 ? <p className={mine.empty}>Nothing saved yet. Save keeps the current inputs in this browser.</p> : (
              <ul>
                {saved.map((s) => (
                  <li key={s.id}>
                    <button type="button" className={mine.load} onClick={() => { onLoad(s.query); setOpen(false); }} data-testid="saved-load">{s.name}</button>
                    <button type="button" className={mine.del} onClick={() => del(s.id)} aria-label={`Delete ${s.name}`} data-testid="saved-delete">Delete</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      {why && <p className={mine.note} id="cmp-why" data-testid="cmp-why">{why}</p>}
      {note && <p className={mine.note} role="status" data-testid="save-note">{note} Saved scenarios live in this browser only.</p>}
    </div>
  );
}
