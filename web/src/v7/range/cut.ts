// The `rs` parameter of the address: "more batteries nearby", the share of the daily spread that goes away.
import { pathOf, resolveHash } from '../../shell/route';
import { SPREAD_CUTS, type SpreadCut } from './config';

/** 0, 10, 20 or 30; anything else in the address is 0. */
export function parseCut(query: string | URLSearchParams): SpreadCut {
  const raw = (typeof query === 'string' ? new URLSearchParams(query) : query).get('rs');
  const n = raw === null ? 0 : Number(raw);
  return (SPREAD_CUTS as readonly number[]).includes(n) ? (n as SpreadCut) : 0;
}

/** Writes `rs` into the address of the page that is open and keeps every other parameter. Zero writes none, so plain links stay plain. */
export function writeCut(cut: SpreadCut): void {
  const route = resolveHash(window.location.hash);
  const q = new URLSearchParams(route.query);
  if (cut === 0) q.delete('rs');
  else q.set('rs', String(cut));
  const s = q.toString();
  window.location.hash = `#/${pathOf(route.page)}${s ? `?${s}` : ''}`;
}
