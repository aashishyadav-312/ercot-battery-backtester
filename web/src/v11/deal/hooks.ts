// The page's address as React state. A change rewrites the address without adding a history entry (like the Large load page), so
// typing in a field does not fill the Back button; a link or Back/Forward re-reads it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { paramsHash, readParams, type DealParams } from './address';

export function useDealParams(): [DealParams, (patch: Partial<DealParams>) => void] {
  const [p, setP] = useState<DealParams>(() => readParams(window.location.hash));
  useEffect(() => {
    const on = () => setP(readParams(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const ref = useRef(p);
  ref.current = p;
  const set = useCallback((patch: Partial<DealParams>) => {
    const next = { ...ref.current, ...patch };
    ref.current = next;
    setP(next);
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${paramsHash(next)}`);
  }, []);
  return [p, set];
}
