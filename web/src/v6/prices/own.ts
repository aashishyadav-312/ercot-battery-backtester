// "My prices" (v6 Step 8): one price file a visitor uploads, held in memory under the location code MY_PRICES. It never leaves the
// browser and is not in the address. loadPrices() checks here first, so the solver pool treats it like any other location.
import type { PriceFile } from '../../custom/prices';

export const OWN_CODE = 'MY_PRICES';
/** Shown wherever the location is named. */
export const OWN_LABEL = 'My prices';

let current: { rev: number; file: PriceFile } | null = null;
let revision = 0;

/** Hold (or drop, with null) the uploaded file. Returns the revision the solver should key its caches on. */
export function setOwnPrices(file: PriceFile | null): number {
  revision++;
  current = file ? { rev: revision, file } : null;
  return revision;
}

export const hasOwnPrices = () => current !== null;
export const ownYear = () => current?.file.header.year ?? null;

/**
 * The location code the solver sees: MY_PRICES plus the revision of the upload, so a second upload never reuses the first one's
 * cached results (the solver keys on the location code). Any other code comes back unchanged.
 */
export function solverLocation(code: string): string {
  return code === OWN_CODE && current ? `${OWN_CODE}~${current.rev}` : code;
}

export const isOwnCode = (code: string) => code === OWN_CODE || code.startsWith(`${OWN_CODE}~`);

/** The uploaded file for a year it covers. */
export function ownFile(code: string, year: number): PriceFile {
  if (!current || (code !== OWN_CODE && code !== `${OWN_CODE}~${current.rev}`)) throw new Error('Your uploaded prices are no longer in this tab. Upload the file again.');
  if (current.file.header.year !== year) throw new Error(`Your uploaded prices cover only ${current.file.header.year}.`);
  return current.file;
}
