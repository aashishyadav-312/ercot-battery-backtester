// Reading and shaping the congestion files (docs/PLAN_V12.md, "Shared contracts"). Pure: parse in, rows out. Every parser drops what it
// cannot read rather than throwing, so one bad row never blanks a page.
import { MONTHS } from '../../data/format';
import { WORDS } from './config';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const dateOrNull = (v: unknown): string | null => (typeof v === 'string' && DATE.test(v) ? v : null);

/** Twelve monthly values, January first. Anything else is read as twelve gaps. */
function twelve(v: unknown, fill: number | null): (number | null)[] {
  const a = Array.isArray(v) ? v : [];
  return Array.from({ length: 12 }, (_, i) => numOrNull(a[i]) ?? fill);
}

// ------------------------------------------------------------------ index

export interface CongestionIndex {
  /** Years that have constraint and node files, oldest first. */
  years: number[];
  /** Last day the binding data reaches, YYYY-MM-DD. */
  through: string | null;
  /** The TPIT report's own month, YYYY-MM-DD. */
  projectsAsOf: string | null;
}

export function parseIndex(raw: unknown): CongestionIndex | null {
  if (!isObj(raw) || !Array.isArray(raw.years)) return null;
  const years = [...new Set(raw.years.map(Number).filter((y) => Number.isInteger(y) && y > 2000 && y < 2100))].sort((a, b) => a - b);
  if (!years.length) return null;
  return { years, through: dateOrNull(raw.through), projectsAsOf: dateOrNull(raw.projectsAsOf) };
}

// ------------------------------------------------------------------ constraints

export interface Constraint {
  /** ERCOT's constraint name, the key everything else points at. */
  id: string;
  name: string;
  /** "FROM_TO" station pair; empty for a constraint that is not one line. */
  monitored: string;
  contingency: string;
  kv: number | null;
  /** ERCOT groups several lines into one limit (WESTEX, NELRIO): there is no single line to name. */
  interface: boolean;
  /** Binding hours by month, January first (0 where nothing bound). */
  hours: number[];
  /** Mean and maximum shadow price by month in $/MWh; null where nothing bound. */
  meanShadow: (number | null)[];
  maxShadow: (number | null)[];
  hoursYear: number;
}

export interface ConstraintsFile { year: number; constraints: Constraint[] }

export function parseConstraints(raw: unknown): ConstraintsFile | null {
  if (!isObj(raw) || !Array.isArray(raw.constraints)) return null;
  const year = Number(raw.year);
  if (!Number.isInteger(year)) return null;
  const constraints: Constraint[] = [];
  for (const r of raw.constraints) {
    if (!isObj(r)) continue;
    const id = str(r.id) ?? str(r.name);
    if (!id) continue;
    const hours = twelve(r.hours, 0).map((h) => h ?? 0);
    const total = numOrNull(r.hoursYear) ?? hours.reduce((s, h) => s + h, 0);
    constraints.push({
      id, name: str(r.name) ?? id, monitored: str(r.monitored) ?? '', contingency: str(r.contingency) ?? '', kv: numOrNull(r.kv), interface: r.interface === true,
      hours, meanShadow: twelve(r.meanShadow, null), maxShadow: twelve(r.maxShadow, null), hoursYear: total,
    });
  }
  constraints.sort((a, b) => b.hoursYear - a.hoursYear || a.id.localeCompare(b.id));
  return { year, constraints };
}

/** "FROM to TO" for a monitored pair, or null when the constraint is not a single line (see `interfaceText`). */
export function lineText(c: Pick<Constraint, 'monitored' | 'kv'>): string | null {
  if (!c.monitored) return null;
  const parts = c.monitored.split('_').filter(Boolean);
  const pair = parts.length === 2 ? `${parts[0]} to ${parts[1]}` : c.monitored.replace(/_/g, ' ');
  return `${pair}${c.kv ? `, ${c.kv} kV` : ''}`;
}

// ------------------------------------------------------------------ node associations

export interface Assoc {
  /** Constraint id. */
  c: string;
  /** $/MWh of average basis (lift x share), signed. */
  contribution: number;
  lift: number | null;
  share: number | null;
  hours: number | null;
}
export interface NodesFile { year: number; nodes: Record<string, Assoc[]> }

export function parseNodes(raw: unknown): NodesFile | null {
  if (!isObj(raw) || !isObj(raw.nodes)) return null;
  const year = Number(raw.year);
  if (!Number.isInteger(year)) return null;
  const nodes: Record<string, Assoc[]> = {};
  for (const [code, list] of Object.entries(raw.nodes)) {
    if (!Array.isArray(list)) continue;
    const rows: Assoc[] = [];
    for (const r of list) {
      if (!isObj(r)) continue;
      const c = str(r.c);
      const contribution = numOrNull(r.contribution);
      if (c && contribution !== null) rows.push({ c, contribution, lift: numOrNull(r.lift), share: numOrNull(r.share), hours: numOrNull(r.hours) });
    }
    if (rows.length) nodes[code] = rows.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
  }
  return { year, nodes };
}

/** Nodes associated with one constraint, strongest first. */
export function nodesFor(file: NodesFile, id: string): { code: string; contribution: number }[] {
  const out: { code: string; contribution: number }[] = [];
  for (const [code, rows] of Object.entries(file.nodes)) {
    const hit = rows.find((r) => r.c === id);
    if (hit) out.push({ code, contribution: hit.contribution });
  }
  return out.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution) || a.code.localeCompare(b.code));
}

// ------------------------------------------------------------------ planned projects

export interface ProjectMatch { c: string; kind: 'element' | 'county' }
export interface Project {
  id: string;
  title: string;
  owner: string;
  status: string;
  inService: string | null;
  dateKind: string;
  datePassed: boolean;
  kv: number | null;
  counties: string[];
  stations: string[];
  sheet: string;
  matched: ProjectMatch[];
}

export function parseProjects(raw: unknown): Project[] | null {
  if (!isObj(raw) || !Array.isArray(raw.projects)) return null;
  const out: Project[] = [];
  for (const r of raw.projects) {
    if (!isObj(r)) continue;
    const id = str(r.id) ?? (typeof r.id === 'number' ? String(r.id) : null);
    if (!id) continue;
    const matched: ProjectMatch[] = [];
    for (const m of Array.isArray(r.matched) ? r.matched : []) {
      if (isObj(m) && str(m.c) && (m.kind === 'element' || m.kind === 'county')) matched.push({ c: m.c as string, kind: m.kind });
    }
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
    out.push({
      id, title: str(r.title) ?? `Project ${id}`, owner: str(r.owner) ?? '', status: str(r.status) ?? '', inService: dateOrNull(r.inService),
      dateKind: str(r.dateKind) ?? '', datePassed: r.datePassed === true, kv: numOrNull(r.kv), counties: list(r.counties), stations: list(r.stations),
      sheet: str(r.sheet) ?? '', matched,
    });
  }
  return out;
}

/** Projects that may relieve a constraint: element matches first, then county, then the soonest date. No date sorts last. */
export function projectsFor(projects: readonly Project[], id: string): { project: Project; kind: ProjectMatch['kind'] }[] {
  const rows: { project: Project; kind: ProjectMatch['kind'] }[] = [];
  for (const p of projects) {
    const hit = p.matched.find((m) => m.c === id);
    if (hit) rows.push({ project: p, kind: hit.kind });
  }
  const rank = (k: ProjectMatch['kind']) => (k === 'element' ? 0 : 1);
  return rows.sort((a, b) => rank(a.kind) - rank(b.kind) || (a.project.inService ?? '9999').localeCompare(b.project.inService ?? '9999') || a.project.id.localeCompare(b.project.id));
}

export interface DateView {
  text: string;
  /** The date has passed and ERCOT has not said the project is done. Shown in the "date passed, not confirmed" style. */
  passed: boolean;
}

/**
 * How a project's date reads. A completed project says "In service <date>". Anything on the Planned or Future sheets whose date is
 * before the report's own month (`asOf`), or that the file flagged `datePassed`, says "date passed, not confirmed" and keeps its date.
 */
export function dateView(p: Pick<Project, 'inService' | 'datePassed' | 'sheet'> & { status?: string }, asOf: string | null): DateView {
  const completed = p.sheet.toLowerCase() === 'completed' || (p.status ?? '').toLowerCase() === 'in_service';
  if (!p.inService) return { text: WORDS.noDate, passed: false };
  const when = longMonth(p.inService);
  if (completed) return { text: `In service ${when}`, passed: false };
  const passed = p.datePassed || (asOf !== null && p.inService < asOf.slice(0, 8) + '01');
  return passed ? { text: `${when}, ${WORDS.datePassed}`, passed: true } : { text: `Expected ${when}`, passed: false };
}

/** "under_construction" as "Under construction". */
export function statusText(status: string): string {
  const t = status.replace(/_/g, ' ').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}

/** "Mar 2027" from a YYYY-MM-DD date. */
export function longMonth(date: string): string {
  const m = Number(date.slice(5, 7));
  return `${MONTHS[m - 1] ?? ''} ${date.slice(0, 4)}`.trim();
}

// ------------------------------------------------------------------ months

/** Month names for a year, only the months the data reaches ("2026-12-12" through means January to December of 2026). */
export function monthsOf(year: number, through: string | null): string[] {
  let last = 12;
  if (through) {
    const ty = Number(through.slice(0, 4));
    const tm = Number(through.slice(5, 7));
    if (ty < year) last = 0;
    else if (ty === year) last = tm;
  }
  return Array.from({ length: last }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
}

/** The month index 0..11 of `YYYY-MM`. */
export const monthIndex = (month: string): number => Number(month.slice(5, 7)) - 1;

export const monthName = (month: string): string => `${MONTHS[monthIndex(month)] ?? ''} ${month.slice(0, 4)}`.trim();

/** The constraints that bound in one month (index 0..11), most hours first, then most hours in the year. */
export function rankByMonth(file: ConstraintsFile, mi: number): Constraint[] {
  return file.constraints.filter((c) => c.hours[mi] > 0).sort((a, b) => b.hours[mi] - a.hours[mi] || b.hoursYear - a.hoursYear || a.id.localeCompare(b.id));
}

/** How strongly a constraint is binding in a month, 0 to 1: its hours in that month over its busiest month. */
export function strength(c: Constraint, mi: number): number {
  const peak = Math.max(...c.hours, 0);
  return peak > 0 ? Math.min(1, Math.max(0, c.hours[mi] / peak)) : 0;
}

/** The busiest month of a constraint, 0..11, or -1 when it never bound. */
export function peakMonth(c: Constraint): number {
  const peak = Math.max(...c.hours, 0);
  return peak > 0 ? c.hours.indexOf(peak) : -1;
}

/** Hours and shadow price of the year's busiest constraint over all months that bound, for the page tiles. */
export function yearStats(file: ConstraintsFile): { count: number; top: Constraint | null; highestMean: { c: Constraint; month: number; value: number } | null } {
  const top = file.constraints[0] ?? null;
  let highest: { c: Constraint; month: number; value: number } | null = null;
  for (const c of file.constraints) {
    c.meanShadow.forEach((v, month) => {
      if (v !== null && c.hours[month] > 0 && (!highest || v > highest.value)) highest = { c, month, value: v };
    });
  }
  return { count: file.constraints.length, top, highestMean: highest };
}

/** Sign text for a $/MWh figure: "+$2.40" or "-$0.80". */
export function signedMwh(v: number, digits = 2): string {
  const a = Math.abs(v).toFixed(digits);
  return `${v < 0 ? '-' : '+'}$${a}`;
}

/** What to say under a constraint that has no monitored pair. */
export const lineOrInterface = (c: Pick<Constraint, 'monitored' | 'kv' | 'interface'>): string => lineText(c) ?? (c.interface ? 'An interface: several lines under one limit' : 'Line not named in the ERCOT data');

/** True when `month` is the data's last month and the data stops before the month ends. */
export function isPartialMonth(month: string, through: string | null): boolean {
  if (!through || through.slice(0, 7) !== month) return false;
  const end = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  return Number(through.slice(8, 10)) < end;
}
