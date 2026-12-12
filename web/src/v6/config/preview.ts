// A preview is the same app built under a version folder such as /ercot-battery-backtester/v6/ or /v7/ (VITE_BASE). Pure so it can be tested.

/** True when the app was built with any base other than the site root (the root site is `/` or `/ercot-battery-backtester/`). */
export const isPreviewBase = (base: string): boolean => base !== '/' && base !== '/ercot-battery-backtester/';

export const IS_PREVIEW: boolean = isPreviewBase(import.meta.env.BASE_URL);
