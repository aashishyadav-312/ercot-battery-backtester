// GoatCounter events for the watchlist (`watch-add`, `watch-remove`, `brief-subscribe`). A no-op where GoatCounter is not loaded.
export type WatchEvent = 'watch-add' | 'watch-remove' | 'brief-subscribe';

export function count(path: WatchEvent): void {
  try { (window as unknown as { goatcounter?: { count: (o: object) => void } }).goatcounter?.count({ path, title: path, event: true }); } catch { /* blocked */ }
}
