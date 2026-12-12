// The Save button above the results (v6 Step 8). v9 Step 4 took out "Add to compare" and the Saved menu: a saved run goes to the
// watchlist (Saved runs on `#/watch`), the one place to reopen, rename or delete it. Comparing starts from the watchlist and the Nodes map.
import { useState } from 'react';
import { MAX_RUNS, addRun, setWatch, useWatch } from '../../v9/watch/store';
import { autoName } from './saved';
import classes from '../../pages/Studio.module.css';
import mine from './WhatIf.module.css';

interface Props {
  /** The scenario query now in the address, for Save. */
  query: string;
}

export function Toolbar({ query }: Props) {
  const watch = useWatch();
  const [note, setNote] = useState<string | null>(null);

  const save = () => {
    const next = addRun(watch.state, { name: autoName(query), query });
    const kept = setWatch(next);
    setNote(kept ? `Saved to your watchlist: ${next.runs.length} of ${MAX_RUNS} runs.` : 'Could not keep this run: this browser is not allowing storage.');
  };

  return (
    <div className={mine.toolbar} role="group" aria-label="Save this run" data-testid="toolbar">
      <button type="button" className={classes.secondary} onClick={save} data-testid="save-scenario">Save run</button>
      {note && (
        <p className={mine.note} role="status" data-testid="save-note">
          {note} <a href="#/watch" data-testid="saved-runs-link">Open Saved runs</a>. They live in this browser only.
        </p>
      )}
    </div>
  );
}
