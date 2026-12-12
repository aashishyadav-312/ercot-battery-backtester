// "Nearest node to Ector County, 6 miles", shown above the report when the visitor arrived from a county, city or point.
import { useEffect, useState } from 'react';
import { nearNote } from './links';
import classes from './nearest.module.css';

const hashQuery = () => (window.location.hash.includes('?') ? window.location.hash.slice(window.location.hash.indexOf('?') + 1) : '');

export function NearestNote({ query }: { query?: string }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (query !== undefined) return;
    const on = () => tick((n) => n + 1);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, [query]);
  const note = nearNote(query ?? hashQuery());
  if (!note) return null;
  const miles = Math.round(note.miles * 10) === 0 ? 'at the place' : `${note.miles.toLocaleString('en-US', { maximumFractionDigits: 1 })} mile${note.miles === 1 ? '' : 's'}`;
  return (
    <p className={classes.note} data-testid="nearest-note" role="note">
      Nearest node to <strong>{note.place}</strong>, {miles}. <a href="#/nodes">Pick another on the map</a>
    </p>
  );
}
