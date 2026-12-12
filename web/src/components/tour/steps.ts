// First-visit tour: copy, "seen" memory and placement. Pure functions and one tiny event, so the rules are testable
// without the DOM (the component in Tour.tsx only wires them up).
export interface TourStep {
  /** Matches a `data-tour` attribute on the element the step points at. */
  anchor: string;
  /** Used when `anchor` is not on the page (Home's top-nodes list carries `home-range`, the header's watchlist star `header-watch`; a build without them points at the Nodes tab). */
  fallback?: string;
  title: string;
  body: string;
}

export const TOUR_STEPS: TourStep[] = [
  { anchor: 'hero-search', title: 'Search', body: 'Type a county, a city, a node or a latitude and longitude. Press / on any page to search from anywhere.' },
  { anchor: 'home-range', fallback: 'tab-nodes', title: 'Range', body: 'Open any node to see a range for its year, from a poor year to a good one, built from past months. Slide in more batteries nearby and watch it fall.' },
  { anchor: 'header-watch', fallback: 'tab-nodes', title: 'Watch', body: 'Press Watch on a node or a battery. The star keeps your list, and every Monday it shows what changed at each one last week.' },
  { anchor: 'tab-battery', title: 'Large load', body: 'Planning a data center or another big load? Open Battery, then Large load, to size a battery for the hours the grid could cut you off, with its cost and what it earns.' },
];

/** Kept for callers that still pass the flags. The tour is the same for everyone: four steps, search first. */
export const tourSteps = (_v4 = true, _v5 = true): TourStep[] => TOUR_STEPS;

/** Finishing the tour (Done) is remembered for good. */
export const DONE_KEY = 'chargeline-tour-done';
/** Skipping or Esc is remembered for this browser session only (it survives a refresh, not closing the browser). */
export const SHOWN_KEY = 'chargeline-tour-shown';
/** Viewports narrower than this get the popover docked to the bottom edge, pointing at nothing. */
export const PHONE_MAX = 640;

/** Set on any close, so the tour never auto-opens twice in one page session even when storage is blocked. */
let seenThisSession = false;

const read = (store: () => Storage, key: string) => { try { return store().getItem(key) === '1'; } catch { return false; } };
const write = (store: () => Storage, key: string) => { try { store().setItem(key, '1'); } catch { /* storage blocked: the in-memory flag covers this page session */ } };

export function hasSeenTour(): boolean {
  return seenThisSession || read(() => sessionStorage, SHOWN_KEY) || read(() => localStorage, DONE_KEY);
}

/** `completed` is true only when the visitor reached Done. */
export function markTourSeen(completed = false): void {
  seenThisSession = true;
  write(() => sessionStorage, SHOWN_KEY);
  if (completed) write(() => localStorage, DONE_KEY);
}

/** Test hook: forget the in-memory flag. */
export function resetTourSession(): void { seenThisSession = false; }

/** The tour opens by itself on Home, once per browser session, until the visitor has finished it. */
export function shouldAutoStart(page: string): boolean {
  return page === 'home' && !hasSeenTour();
}

const REPLAY_EVENT = 'chargeline:tour';

/** Ask the tour to start again from step 1 (footer link, Learn). It goes to Home first when needed. */
export function requestTour(): void {
  window.dispatchEvent(new Event(REPLAY_EVENT));
}
export function onTourRequest(fn: () => void): () => void {
  window.addEventListener(REPLAY_EVENT, fn);
  return () => window.removeEventListener(REPLAY_EVENT, fn);
}

export interface Box { left: number; top: number; width: number; height: number }
export interface Placement {
  left: number; top: number; originX: number; originY: number;
  /** Which edge of the popover points at the anchor; "over" means it had no room beside it and sits on top, pointing at nothing. */
  side: 'below' | 'above' | 'over';
}

const GAP = 12;
const MARGIN = 12;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/**
 * Where the popover goes: under its anchor if it fits, else above it, else at the bottom of the viewport with no pointer.
 * It is centred on a small anchor and left-aligned with a wide one, and kept inside the viewport. `minTop` is the bottom
 * edge of the sticky header. `origin` is the anchor's centre in the popover's own coordinates, so the open animation
 * grows from the anchor.
 */
export function placePopover(a: Box, pop: { width: number; height: number }, vp: { width: number; height: number }, minTop = MARGIN): Placement {
  const cx = a.left + a.width / 2;
  const left = clamp(a.width > pop.width ? a.left : cx - pop.width / 2, MARGIN, vp.width - pop.width - MARGIN);
  const originX = clamp(cx - left, 0, pop.width);
  const below = a.top + a.height + GAP;
  if (below + pop.height <= vp.height - MARGIN) return { left, top: below, originX, originY: 0, side: 'below' };
  const above = a.top - GAP - pop.height;
  if (above >= minTop) return { left, top: above, originX, originY: pop.height, side: 'above' };
  return { left, top: clamp(vp.height - MARGIN - pop.height, MARGIN, vp.height), originX, originY: pop.height / 2, side: 'over' };
}
