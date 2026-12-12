import type { Selection } from './types';
import { latestYear } from '../v7/config/latestYear';

/** The battery used everywhere a page needs "a sensible default": Houston Hub, 2 hours of storage, $10/MWh wear, in the latest year on file (2026 to date). */
export const START_DEFAULTS: Selection = {
  location: 'HB_HOUSTON',
  duration: 2,
  get year() { return latestYear(); },
  deg: 10,
};
