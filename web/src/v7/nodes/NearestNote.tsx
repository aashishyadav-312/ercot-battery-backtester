// "Nearest node to Ector County, 6 miles", shown above the report when the visitor arrived from a county, city or point.
import { useEffect, useState } from 'react';
import { nearNote } from './links';
import classes from './nearest.module.css';

export function NearestNote({ query }: { query?: string }) {
  const read = () => nearNote(query ?? (window.location.hash.includes('?') ? window.location.hash.slice(window.location.hash.indexOf('?') + 1) : ''));
  const [note, setNote] = useState(read);
  useEffect(() => {
    const on = () => setNote(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);
  if (!note) return null;
  const miles = note.miles < 0.05 ? 'at the place' : `${note.miles.toLocaleString('en-US', { maximumFractionDigits: 1 })} mile${note.miles === 1 ? '' : 's'}`;
  return (
    <p className={classes.note} data-testid="nearest-note" role="note">
      Nearest node to <strong>{note.place}</strong>, {miles}. <a href="#/nodes">Pick another on the map</a>
    </p>
  );
}
