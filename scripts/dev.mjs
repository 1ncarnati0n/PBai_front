// `pnpm dev`: run the backend and the page for this computer, on http://127.0.0.1:5173.
// `pnpm dev:remote`: the same for another device on the tailnet, on port 4400.
// The page and /api share that address, so it also works in embedded browsers that
// refuse requests to a second port.
// Like `make dev`: main shows what .env says, any other branch made-up data.
//
//   PBAI_SOURCE       mock shows made-up data on main too
//   PBAI_BACKEND_DIR  backend checkout (default: PBai_backEnd beside this repository)
//   PBAI_DEV_HOST     address for dev:remote (default: this machine's Tailscale IPv4)
//   PBAI_DEV_PORT     default 5173, or 4400 for dev:remote
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { refusal, sameOriginApi } from '../src/lib/api/connection.ts';

const front = dirname(dirname(fileURLToPath(import.meta.url)));
const API = '127.0.0.1:8780';
const remote = process.argv.includes('--remote');
const port = process.env.PBAI_DEV_PORT ?? (remote ? '4400' : '5173');

function fail(message) {
  console.error(message);
  process.exit(1);
}
const run = (cmd, args, options) => execFileSync(cmd, args, { encoding: 'utf8', ...options }).trim();
// A linked worktree is not beside the backend, and has no .env: look from the main checkout.
const mainCheckout = (dir) => dirname(run('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: dir }));

let host = remote ? process.env.PBAI_DEV_HOST : '127.0.0.1';
let name = remote ? undefined : 'localhost';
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
const addresses = origins.map((o) => `  ${o}`).join('\n');
if (await sameOriginApi(origins[0])) {
  console.log(`\nPBai가 이미 떠 있습니다.\n${addresses}\n`);
  process.exit();
}

const children = [];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const c of children) c.kill();
}
function start(cmd, args, options) {
  const c = spawn(cmd, args, { stdio: 'inherit', ...options });
  c.on('error', () => stop(1));
  c.on('exit', (code) => stop(code ?? 1)); // one is no use without the other
  children.push(c);
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => stop(0));

/** Starts the backend, waits until it answers, and tells what it shows. */
async function startBackend() {
  const backend = resolve(process.env.PBAI_BACKEND_DIR ?? join(mainCheckout(front), '..', 'PBai_backEnd'));
  if (!existsSync(join(backend, 'go.mod'))) fail(`백엔드를 찾지 못했습니다: ${backend}\nPBAI_BACKEND_DIR로 위치를 알려 주세요.`);
  const envFile = [backend, mainCheckout(backend)].map((d) => join(d, '.env')).find((f) => existsSync(f));
  if (!envFile) fail('백엔드 .env가 없습니다. .env.example을 복사하고 PBAI_API_TOKEN을 채우세요.');

  const file = parseEnv(readFileSync(envFile, 'utf8'));
  // The real account only when both checkouts are on main, as the page itself demands.
  const [page, api] = [front, backend].map((cwd) => run('git', ['branch', '--show-current'], { cwd }));
  const wanted = process.env.PBAI_SOURCE || file.PBAI_SOURCE || 'mock';
  const source = refusal(wanted, page) || refusal(wanted, api) ? 'mock' : wanted;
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
  start(join(bin, 'pbai-server'), [], { cwd: backend, env });
  // It asks the broker for the account before it listens, and a page opened sooner could only say it cannot connect.
  while (!stopping && !(await sameOriginApi(`http://${API}`))) await sleep(200);
  return `${source.toUpperCase()}, 화면 ${page || '브랜치 없음'} · 백엔드 ${api || '브랜치 없음'}, ${backend}${source === wanted ? '' : '. 실계좌는 둘 다 main일 때만 뜹니다'}`;
}

// Only one backend may read the real account, so one that is up already is used as it is.
const shown = (await sameOriginApi(`http://${API}`)) ? `떠 있던 백엔드 ${API}` : await startBackend();
if (!stopping) {
  // Reachable from outside, so it is given none of the keys in .env.
  start(process.execPath, ['node_modules/vite/bin/vite.js', 'dev', '--host', host, '--port', port, '--strictPort'], {
    cwd: front,
    env: { ...process.env, PBAI_DEV_API: `http://${API}`, PBAI_DEV_NAME: name ?? '' }
  });
  console.log(`\nPBai (${shown})\n${addresses}\n`);
}
