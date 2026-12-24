/// <reference types="node" />
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

// Runs against the built dist (vite preview) and a real backend on a throwaway
// database, cross-origin like production. Never touches data/.
// shortcut: each config load makes a temp dir and nothing deletes it; add a globalTeardown if they pile up.
const dbDir = mkdtempSync(join(tmpdir(), 'pbai-e2e-'));
const API = 'http://127.0.0.1:18780';
const WEB = 'http://127.0.0.1:14173';

export const E2E_TOKEN = 'e2e-token';

export default defineConfig({
  testDir: 'e2e',
  use: { baseURL: WEB, colorScheme: 'dark' },
  webServer: [
    {
      // The backend is a sibling checkout of PBai_backEnd (override with PBAI_BACKEND_DIR).
      command: 'go run ./cmd/pbai-server',
      cwd: process.env.PBAI_BACKEND_DIR ?? '../PBai_backEnd',
      url: `${API}/api/v1/health`, // answers 401 without a token, which counts as up
      env: {
        PBAI_SOURCE: 'mock',
        PBAI_DB_DIR: dbDir,
        PBAI_ADDR: '127.0.0.1:18780',
        PBAI_DAILY_CAPTURE: 'off', // a run at its hour would add a snapshot in the middle of a test
        PBAI_API_TOKEN: E2E_TOKEN,
        PBAI_ALLOWED_ORIGINS: WEB
      },
      reuseExistingServer: false
    },
    {
      command: 'pnpm exec vite preview --host 127.0.0.1 --port 14173 --strictPort',
      url: WEB,
      reuseExistingServer: false
    }
  ]
});
