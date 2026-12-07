// One tiny event, so the header button and the keyboard shortcut open the same panel without sharing state.
const OPEN = 'chargeline:search';

export function openSearch(): void {
  window.dispatchEvent(new Event(OPEN));
}
export function onSearchOpen(fn: () => void): () => void {
  window.addEventListener(OPEN, fn);
  return () => window.removeEventListener(OPEN, fn);
}
