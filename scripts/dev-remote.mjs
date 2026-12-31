// `pnpm dev:remote`: run the backend and the dev server for another device on the
// tailnet, on one address. The page and /api share that address, so it also works
// in embedded browsers that refuse requests to a second port.
// Like `make dev`: main and stage show what .env says, any other branch made-up data.
//
//   PBAI_SOURCE       mock shows made-up data on main and stage too
//   PBAI_BACKEND_DIR  backend checkout (default: PBai_backEnd beside this repository)
//   PBAI_DEV_HOST     address to listen on (default: this machine's Tailscale IPv4)
//   PBAI_DEV_PORT     default 4400
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { refusal } from '../src/lib/api/connection.ts';

const front = dirname(dirname(fileURLToPath(import.meta.url)));
const API = '127.0.0.1:8780';
const port = process.env.PBAI_DEV_PORT ?? '4400';

function fail(message) {
  console.error(message);
  process.exit(1);
}
const run = (cmd, args, options) => execFileSync(cmd, args, { encoding: 'utf8', ...options }).trim();
// A linked worktree is not beside the backend, and has no .env: look from the main checkout.
const mainCheckout = (dir) => dirname(run('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: dir }));

const backend = resolve(process.env.PBAI_BACKEND_DIR ?? join(mainCheckout(front), '..', 'PBai_backEnd'));
if (!existsSync(join(backend, 'go.mod'))) fail(`백엔드를 찾지 못했습니다: ${backend}\nPBAI_BACKEND_DIR로 위치를 알려 주세요.`);
const envFile = [backend, mainCheckout(backend)].map((d) => join(d, '.env')).find((f) => existsSync(f));
if (!envFile) fail('백엔드 .env가 없습니다. .env.example을 복사하고 PBAI_API_TOKEN을 채우세요.');

let host = process.env.PBAI_DEV_HOST;
let name;
if (!host) {
  try {
    const self = JSON.parse(run('tailscale', ['status', '--json'])).Self;
    host = self.TailscaleIPs.find((ip) => ip.includes('.'));
    name = self.DNSName.replace(/\.$/, '');
  } catch {
    fail('Tailscale 주소를 읽지 못했습니다. Tailscale을 켜거나 PBAI_DEV_HOST를 지정하세요.');
  }
}
const origins = [host, name].filter(Boolean).map((h) => `http://${h}:${port}`);

const file = parseEnv(readFileSync(envFile, 'utf8'));
// The real account only when both checkouts are on main or stage, as the page itself demands.
const [page, api] = [front, backend].map((cwd) => run('git', ['branch', '--show-current'], { cwd }));
const source = refusal('live', page) || refusal('live', api) ? 'mock' : process.env.PBAI_SOURCE || file.PBAI_SOURCE || 'mock';

const env = {
  ...process.env,
  ...file,
  PATH: [process.env.PATH, join(homedir(), '.local/go/bin'), '/usr/local/go/bin'].join(delimiter),
  PBAI_SOURCE: source,
  PBAI_ADDR: API, // only the dev server is reachable from outside
  PBAI_ALLOWED_ORIGINS: origins.join(',')
};

// Built, not `go run`: a signal to `go run` leaves the server behind.
const bin = mkdtempSync(join(tmpdir(), 'pbai-dev-'));
process.on('exit', () => rmSync(bin, { recursive: true, force: true }));
try {
  execFileSync('go', ['build', '-o', join(bin, 'pbai-server'), './cmd/pbai-server'], { cwd: backend, env, stdio: 'inherit' });
} catch {
  fail('백엔드를 빌드하지 못했습니다.');
}

const children = [
  spawn(join(bin, 'pbai-server'), { cwd: backend, env, stdio: 'inherit' }),
  // Reachable from outside, so it is given none of the keys in .env.
  spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'dev', '--host', host, '--port', port, '--strictPort'], {
    cwd: front,
    env: { ...process.env, PBAI_DEV_API: `http://${API}`, PBAI_DEV_NAME: name ?? '' },
    stdio: 'inherit'
  })
];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const c of children) c.kill();
}
for (const c of children) {
  c.on('error', () => stop(1));
  c.on('exit', (code) => stop(code ?? 1)); // one is no use without the other
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => stop(0));
console.log(`\nPBai (${source.toUpperCase()}, 화면 ${page || '브랜치 없음'} · 백엔드 ${api || '브랜치 없음'}, ${backend})\n${origins.map((o) => `  ${o}`).join('\n')}\n`);
