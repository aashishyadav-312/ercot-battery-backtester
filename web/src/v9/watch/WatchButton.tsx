// "Watch" on a node report or a battery page (v9 Step 2). Adds or removes the code in the watchlist; the header star counts it.
import { useEffect, useState } from 'react';
import { Button } from '@mantine/core';
import { MAX_ASSETS, MAX_NODES, useWatch, type WatchKind } from './store';
import { StarIcon } from './StarIcon';
import classes from './Watch.module.css';

export function WatchButton({ kind, id, size = 'md' }: { kind: WatchKind; id: string; size?: 'sm' | 'md' }) {
  const watch = useWatch();
  const on = watch.has(kind, id);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(''), 4000);
    return () => clearTimeout(t);
  }, [note]);
  const noun = kind === 'node' ? 'node' : 'battery';
  const click = () => {
    const r = watch.toggle(kind, id);
    setNote(
      r === 'added' ? `Watching ${id}.` : r === 'removed' ? `Stopped watching ${id}.`
        : r === 'full' ? `The watchlist holds at most ${kind === 'node' ? MAX_NODES : MAX_ASSETS} ${noun}s. Remove one first.` : `${id} cannot be watched.`,
    );
  };
  return (
    <span className={classes.watchWrap}>
      <Button
        variant={on ? 'filled' : 'default'} size={size} radius="xl" leftSection={<StarIcon filled={on} size={16} />}
        aria-pressed={on} onClick={click} data-testid="watch-button" data-watching={on ? '' : undefined}
        title={on ? `Stop watching this ${noun}` : `Watch this ${noun}: see what changed each week`}
      >
        {on ? 'Watching' : 'Watch'}
      </Button>
      <span className={classes.srOnly} role="status" aria-live="polite">{note}</span>
      {note && !watch.persisted && <span className={classes.hint}>This browser is not saving the list, so it lasts for this visit only.</span>}
      {note.startsWith('The watchlist holds') && <span className={classes.hint}>{note}</span>}
    </span>
  );
}
