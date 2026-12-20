import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

// No dev proxy on purpose: the browser talks to the backend cross-origin, as in production.
export default defineConfig({
  plugins: [
    tailwindcss(),
    // SvelteKit 3 takes its config here; svelte.config.js is no longer read.
    // SPA: every route falls back to index.html (nothing is prerendered, so it cannot clash).
    sveltekit({ adapter: adapter({ fallback: 'index.html' }) })
  ],
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  test: { include: ['src/**/*.test.ts'] }
});
