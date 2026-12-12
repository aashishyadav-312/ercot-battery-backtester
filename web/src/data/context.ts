// Context layers (Phase 17): fleet size, interconnection queue, weather and solar/wind share.
// These are descriptive series shown beside the backtest results. Nothing here feeds the optimizer,
// and the sentences built from them state what moved together, never what caused what.
import type { LocationRec } from './types';

export interface FleetPoint { month: string; mw: number; mwh: number; units: number }
export interface QueueCounty { mw: number; projects: number; mw_ia_signed: number }
export interface CityWeather { hub: string; lat: number; lon: number; tmax_f: (number | null)[]; tmin_f: (number | null)[] }
export interface YearShare { months: number[]; solar_pct: (number | null)[][]; wind_pct: (number | null)[][] }

export interface ContextFile {
  generated: string;
  fleet: { source: string; as_of: string; filter: string; note: string; monthly: FleetPoint[] };
  queue: { source: string; published: string; note: string; total_mw: number; total_projects: number; counties: Record<string, QueueCounty> };
  weather: { source: string; first_day: string; days: number; note: string; cities: Record<string, CityWeather> };
  fuel: { source: string; definition: string; years: Record<string, YearShare> };
}

// ------------------------------------------------------------ weather
/** City whose weather stands in for each hub (the same cities the Map page draws the hubs at). */
export const HUB_CITY: Record<string, string> = {
  HB_HOUSTON: 'Houston', HB_NORTH: 'Dallas', HB_SOUTH: 'San Antonio', HB_WEST: 'Midland', HB_PAN: 'Amarillo',
};

const rad = (d: number) => (d * Math.PI) / 180;
/** Great-circle distance in km. */
export function haversineKm(a: [number, number], b: [number, number]): number {
  const dLat = rad(b[0] - a[0]);
  const dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Hub city for a hub; for a node, the closest hub city to its plotted position. Undefined when the node has no coordinates. */
export function weatherCity(code: string, ctx: ContextFile, locations: LocationRec[] | undefined): string | undefined {
  if (HUB_CITY[code]) return HUB_CITY[code];
  const l = locations?.find((x) => x.code === code);
  if (l?.lat == null || l.lon == null) return undefined;
  let best: [string, number] | undefined;
  for (const [city, c] of Object.entries(ctx.weather.cities)) {
    const d = haversineKm([l.lat, l.lon], [c.lat, c.lon]);
    if (!best || d < best[1]) best = [city, d];
  }
  return best?.[0];
}

export interface DayWeather { city: string; hi: number; lo: number }

/** High and low (°F) on an ISO date, or undefined when the date lies outside the weather file or is missing. */
export function weatherOn(ctx: ContextFile, city: string | undefined, date: string): DayWeather | undefined {
  const c = city ? ctx.weather.cities[city] : undefined;
  if (!c) return undefined;
  const day = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000;
  const i = Math.round(day(date) - day(ctx.weather.first_day));
  const hi = c.tmax_f[i];
  const lo = c.tmin_f[i];
  return i >= 0 && hi != null && lo != null ? { city: city!, hi, lo } : undefined;
}

// ------------------------------------------------------------ solar and wind share
/** Average share (%) by hour over the given months, skipping months with no data. */
export function avgShareByHour(grid: (number | null)[][], months: number[]): (number | null)[] {
  return Array.from({ length: 24 }, (_, h) => {
    const v = months.map((m) => grid[m - 1]?.[h]).filter((x): x is number => x != null);
    return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
  });
}

// ------------------------------------------------------------ interconnection queue
/** Match key for county names: us-atlas writes "McLennan", the ERCOT report "Mclennan". */
export const countyKey = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
