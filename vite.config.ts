import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

// No dev proxy by default, on purpose: the browser talks to the backend cross-origin, as in production.
// Only scripts/dev-remote.mjs sets these, to serve the page and the API on one address.
const { PBAI_DEV_API, PBAI_DEV_NAME } = process.env;
const remote = PBAI_DEV_API ? { proxy: { '/api': { target: PBAI_DEV_API, ws: true } }, allowedHosts: PBAI_DEV_NAME ? [PBAI_DEV_NAME] : [] } : {};

export default defineConfig({
  plugins: [
    tailwindcss(),
    // SvelteKit 3 takes its config here; svelte.config.js is no longer read.
    // SPA: every route falls back to index.html (nothing is prerendered, so it cannot clash).
    sveltekit({ adapter: adapter({ fallback: 'index.html' }) })
  ],
  server: { port: 5173, strictPort: true, ...remote },
  preview: { port: 4173, strictPort: true },
  test: { include: ['src/**/*.test.ts'] }
});
