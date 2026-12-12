import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// GitHub Pages serves the site from /ercot-battery-backtester/. Routing is
// hash-based (see src/state.tsx), so no server-side rewrites are needed, and the
// data loader prefixes import.meta.env.BASE_URL.
//
// The live Worker (worker/) only allows the GitHub Pages origin, so local dev
// and preview reach it through this proxy (see src/live/live.ts).
const liveProxy = {
  '/live-api': {
    target: 'https://ercot-live.aashishyadav312.workers.dev',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/live-api/, ''),
  },
};

// VITE_BASE moves the whole site: the v6 preview is built with VITE_BASE=/ercot-battery-backtester/v6/, v7 with .../v7/, and so on.
const base = process.env.VITE_BASE ?? '/ercot-battery-backtester/';
/** True for any build under a version folder (v6, v7, ...). It gets a noindex tag here and a Preview pill in the header (see src/v6/config/preview.ts). */
const isPreview = base !== '/' && base !== '/ercot-battery-backtester/'; // keep in step with src/v6/config/preview.ts

/** Adds `<meta name="robots" content="noindex">` to the preview build only, so search engines index the root site alone. */
const previewNoindex = {
  name: 'preview-noindex',
  transformIndexHtml: () => (isPreview ? [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex' }, injectTo: 'head' as const }] : []),
};

export default defineConfig({
  base,
  server: { proxy: liveProxy },
  preview: { proxy: liveProxy },
  plugins: [react(), previewNoindex],
  build: { chunkSizeWarningLimit: 1200 },
  // Unit tests run with V4 off unless VITE_V4 is set in the shell (CI runs them both ways); a test that needs V4 mocks the flag.
  // The same goes for VITE_V5 (V5 also needs V4 on, so the web-v5 job sets both).
  test: { env: { VITE_V4: process.env.VITE_V4 ?? '0', VITE_V5: process.env.VITE_V5 ?? '0' } },
});
