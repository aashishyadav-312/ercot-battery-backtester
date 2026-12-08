// Address of a built-in price file. The single-worker run that lived here was replaced by the v6 solver pool
// (src/v6/solve) and removed in v6 Step 11; Data Center mode still reads price files through this helper.
import dataVersion from '../data/data-version.json';

const PRICES = `${import.meta.env.BASE_URL}data/prices/`;

export function priceUrl(location: string, year: number) {
  return `${PRICES}${location}_${year}.ebp?v=${dataVersion.version}`;
}
