// Where a visitor goes after choosing a place on Home. One function, so the target page is changed in one line.

/**
 * Hash for a chosen place: `#/site`, which opens the report of the nearest node that has one (V7). `place` is the name the visitor
 * picked (a county or city); the report says "Nearest node to <place>".
 */
export function siteHash(lat: number, lon: number, place?: string): string {
  const q = new URLSearchParams({ lat: lat.toFixed(4), lon: lon.toFixed(4) });
  if (place) q.set('place', place);
  return `#/site?${q}`;
}
