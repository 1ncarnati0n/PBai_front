import { spawnSync } from 'node:child_process';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

// Set by scripts/dev.mjs, which serves the page and the API on one address. `vite dev` alone has no proxy,
// and neither has `vite preview`, where the e2e tests talk to the backend cross-origin, as in production.
const { PBAI_DEV_API, PBAI_DEV_NAME } = process.env;
const oneAddress = PBAI_DEV_API ? { proxy: { '/api': { target: PBAI_DEV_API, ws: true } }, allowedHosts: PBAI_DEV_NAME ? [PBAI_DEV_NAME] : [] } : {};

// The branch this page is made from; connection.ts keeps the real account to main and stage. Without git it is empty.
// shortcut: read once at start, so restart `pnpm dev` after switching branches.
const BRANCH = spawnSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).stdout?.trim() ?? '';

export default defineConfig({
  define: { 'import.meta.env.BRANCH': JSON.stringify(BRANCH) },
  plugins: [
    tailwindcss(),
    // SvelteKit 3 takes its config here; svelte.config.js is no longer read.
    // SPA: every route falls back to index.html (nothing is prerendered, so it cannot clash).
    sveltekit({ adapter: adapter({ fallback: 'index.html' }) })
  ],
  server: { port: 5173, strictPort: true, ...oneAddress },
  preview: { port: 4173, strictPort: true },
  test: { include: ['src/**/*.test.ts'] }
});
