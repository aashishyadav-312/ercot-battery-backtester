// Economics inputs added in v6 Step 9: bounds and defaults. Like every Economics default, these are placeholders, not quotes.

/** Durations the Best length card runs, in hours (inside LIMITS.durationH of custom/params.ts). */
export const SIZING_DURATIONS = [0.5, 1, 2, 3, 4, 6, 8] as const;

/**
 * Power-related installed cost (inverters, transformers, interconnection), $ per kW, added to the energy cost x duration. The cost
 * structure follows NREL's Annual Technology Baseline: total cost ($/kW) = energy cost ($/kWh) x duration + power cost ($/kW).
 * The default is 0, so the existing installed cost (a turnkey $/kWh figure) keeps meaning what it meant and every existing number
 * stays the same. Set your own split to see how it moves the best length.
 */
export const POWER_COST = {
  defaultPerKw: 0,
  min: 0,
  max: 5000,
  step: 25,
  placeholder: true,
  source: 'https://atb.nrel.gov/electricity/2024/utility-scale_battery_storage',
  asOf: '2026-12-08',
} as const;

/** Capacity fade, % of capacity lost each year. 0 reproduces the model without fade. */
export const FADE = { defaultPct: 0, min: 0, max: 20, step: 0.5, placeholder: true } as const;
