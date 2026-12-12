// Which copy of a location-year's prices to use: the built-in file or the shared node file. Pure and tiny, so the coverage code can
// import it without the price loader.
import type { NodesIndex } from './index';

/** True when the shared node files have this location-year and reach a later day than `builtInLast` (or there is no built-in file). */
export function liveReachesFurther(nodes: NodesIndex | null, code: string, year: number, builtInLast: string | undefined): boolean {
  const y = nodes?.years[String(year)];
  if (!y || !y.locations.some((l) => l.code === code)) return false;
  return builtInLast === undefined || y.through > builtInLast;
}
