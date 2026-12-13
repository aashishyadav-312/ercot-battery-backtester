// Settings and wording for Market > Constraints and the report's "What drives this premium" (v12 Step 4). Nothing here is a result:
// numbers shown on screen come from the congestion files that Step 3 publishes on data-live (`congestion/`), or from the config below.

/** Where the congestion files live in the shared data (docs/PLAN_V12.md, "Shared contracts"). */
export const CONGESTION_INDEX_PATH = 'congestion/index.json';
export const constraintsPath = (year: number): string => `congestion/constraints_${year}.json`;
export const nodesPath = (year: number): string => `congestion/nodes_${year}.json`;
export const PROJECTS_PATH = 'congestion/projects.json';

/** A constraint needs this many binding hours in a year to be kept (the plan's rule; the files already apply it). Said in the method note. */
export const MIN_BINDING_HOURS = 20;

/** The report lists this many constraints (plan: "the three constraints most associated"). */
export const REPORT_ROWS = 3;
/** Projects shown under a constraint before "more". */
export const PROJECTS_SHOWN = 3;
/** Rows of the constraints table before "Show all". */
export const TABLE_ROWS = 10;
/** Nodes named beside the map. */
export const MAP_LIST_ROWS = 6;

/** Milliseconds each month stays on screen while the map plays. */
export const PLAY_MS_PER_MONTH = 1100;

/** Map marks, in viewBox units of the Nodes map projection (the whole state is 560 wide). */
export const MAP = {
  dotR: 1.6,
  minGlowR: 3,
  maxGlowR: 15,
  /** A glow never dims below this share of its full strength, so a quiet month still shows where the nodes are. */
  floorAlpha: 0.14,
} as const;

/** Map and sparkline geometry (pixels in the sparkline's own viewBox). */
export const SPARK = { w: 120, h: 28, gap: 2 } as const;


/** The few-hours check in model/congestion.py (SPIKE_SHARE, STEADY_KEEP): the node's most extreme share of intervals left out. */
export const FEW_HOURS = { share: 0.005, keep: 0.5, hoursAYear: 44 } as const;
const pctText = (v: number): string => `${+(v * 100).toFixed(1)}%`;
/** "the node's most extreme 0.5% of intervals" */
export const FEW_HOURS_CUT = `the node's most extreme ${pctText(FEW_HOURS.share)} of intervals`;

export const KIND_TEXT = {
  element: 'Named in the project',
  county: 'Same county',
} as const;

export const WORDS = {
  assoc: 'Associated with',
  /** Under every list of constraints and projects. Never "caused by". */
  caveat: 'Public data has no shift factors for every node, so a constraint is associated with a node, not proven to cause its premium.',
  /** Under every project. */
  projectCaveat: 'A project may relieve a constraint. In-service dates are ERCOT’s own, and they move.',
  datePassed: 'date passed, not confirmed',
  /** Under an interface constraint, in place of a project list. */
  interfaceProjects: 'ERCOT does not list the lines inside an interface in this data, so no project is matched to it by name or county. Large regional projects in the tracking report may still raise its limit.',
  noDate: 'no date given',
} as const;

/** Where the plan's sources are, for the method note. */
export const SOURCES = [
  { name: 'ERCOT SCED shadow prices and binding transmission constraints (NP6-86-CD)', url: 'https://www.ercot.com/mp/data-products/data-product-details?id=NP6-86-CD' },
  { name: 'ERCOT day-ahead shadow prices (NP4-191-CD)', url: 'https://www.ercot.com/mp/data-products/data-product-details?id=NP4-191-CD' },
  { name: 'ERCOT Transmission Project and Information Tracking (TPIT)', url: 'https://www.ercot.com/gridinfo/planning' },
] as const;
