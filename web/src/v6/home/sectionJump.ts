// A link can name a Studio section: `#/battery?...&at=plan`. Once the results are on screen Studio scrolls there, once, and takes
// `at` out of the address so a later edit or reload does not jump again. Section ids are Studio's own (v6/studio/model.ts SECTIONS).
import { useEffect } from 'react';
import { SECTIONS } from '../studio/model';
import { STUDIO_SECTION_PARAM } from './model';

/** The section the address asks for, or null. */
export function wantedSection(hash: string): string | null {
  const i = hash.indexOf('?');
  const at = new URLSearchParams(i < 0 ? '' : hash.slice(i + 1)).get(STUDIO_SECTION_PARAM);
  return SECTIONS.some((s) => s.id === at) ? at : null;
}

/** The hash with `at` removed. */
export function withoutSection(hash: string): string {
  const i = hash.indexOf('?');
  if (i < 0) return hash;
  const q = new URLSearchParams(hash.slice(i + 1));
  q.delete(STUDIO_SECTION_PARAM);
  const s = q.toString();
  return s ? `${hash.slice(0, i)}?${s}` : hash.slice(0, i);
}

/** Scroll to the section named by `at` once `ready` is true (the results are showing). */
export function useSectionJump(ready: boolean): void {
  useEffect(() => {
    if (!ready) return;
    const at = wantedSection(window.location.hash);
    if (!at) return;
    const el = document.getElementById(`studio-${at}`);
    if (!el) return;
    el.scrollIntoView?.({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    window.history.replaceState(null, '', withoutSection(window.location.hash));
  }, [ready]);
}
