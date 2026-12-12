// Settings for the batteries-nearby lookup. Nothing here is a result: these are the defaults and a unit conversion.

/** How far a node's neighbours reach. Plan V7: batteries within 50 miles. A choice, not a rule (assumption: true). */
export const DEFAULT_RADIUS_MILES = 50;
/** Exact: 1 mile = 1.609344 km. */
export const KM_PER_MILE = 1.609344;
/** Where the file lives in the shared data (`assets/batteries.json` on branch data-live). */
export const BATTERIES_PATH = 'assets/batteries.json';
