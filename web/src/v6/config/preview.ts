// The v6 preview is the same app built under /ercot-battery-backtester/v6/ (VITE_BASE). Pure so it can be tested.

/** True when the app was built with a base that ends in /v6/, that is, the preview copy of the site. */
export const isPreviewBase = (base: string): boolean => base.endsWith('/v6/');

export const IS_PREVIEW: boolean = isPreviewBase(import.meta.env.BASE_URL);
