// 2안 · 차트 터미널: Terminal / Backtest / AIIsland artboards + updated canvas.json
import { writeFileSync, readFileSync } from 'node:fs';
const dir = new URL('./project/', import.meta.url).pathname;

// ---------- deterministic mock candles (drawing only) ----------
let seed = 7;
const r = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const N = 90;
const C = [];
let p = 480;
for (let i = 0; i < N; i++) {
  const o = p;
  const drift = i < 30 ? -0.004 : i < 60 ? 0.006 : 0.002;
  const c = o * (1 + drift + (r() - 0.5) * 0.024);
  C.push({ o, c, h: Math.max(o, c) * (1 + r() * 0.008), l: Math.min(o, c) * (1 - r() * 0.008), v: 0.4 + r() });
  p = c;
}
// Rescale so the last close is 512.40, the number every panel quotes.
const K = 512.4 / C[N - 1].c;
for (const k of C) for (const key of ['o', 'c', 'h', 'l']) k[key] *= K;
const closes = C.map((x) => x.c);
const sma = (n) => closes.map((_, i) => (i < n - 1 ? null : closes.slice(i - n + 1, i + 1).reduce((a, b) => a + b) / n));
const sd = (n, m) => closes.map((_, i) => (m[i] == null ? null : Math.sqrt(closes.slice(i - n + 1, i + 1).reduce((a, b) => a + (b - m[i]) ** 2, 0) / n)));
const S20 = sma(20), S50 = sma(50), SD = sd(20, S20);
const RSI = closes.map((_, i) => {
  if (i < 14) return null;
  let g = 0, l = 0;
  for (let k = i - 13; k <= i; k++) { const d = closes[k] - closes[k - 1]; d > 0 ? (g += d) : (l -= d); }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
});

// Every number a panel shows comes from the drawn series, so panels agree.
const MA = 62, MB = 84;
const last = C[N - 1], fx = (v) => v.toFixed(2);
const mSlice = closes.slice(MA, MB + 1);
let pk = mSlice[0], mdd = 0;
for (const v of mSlice) { pk = Math.max(pk, v); mdd = Math.min(mdd, v / pk - 1); }
const V = {
  o: fx(last.o), h: fx(last.h), l: fx(last.l), c: fx(last.c),
  chg: `${last.c >= C[N - 2].c ? '+' : ''}${fx(last.c - C[N - 2].c)} · ${last.c >= C[N - 2].c ? '+' : ''}${((last.c / C[N - 2].c - 1) * 100).toFixed(2)}%`,
  s20: fx(S20.at(-1)), s50: fx(S50.at(-1)),
  bb: `${(S20.at(-1) + 2 * SD.at(-1)).toFixed(1)} · ${(S20.at(-1) - 2 * SD.at(-1)).toFixed(1)}`,
  rsi: RSI.at(-1).toFixed(1),
  avgPct: `${((last.c / 487.2 - 1) * 100).toFixed(2)}%`,
  mPct: `${C[MB].c >= C[MA].c ? '+' : ''}${((C[MB].c / C[MA].c - 1) * 100).toFixed(2)}%`,
  mBars: MB - MA, mDd: `${(mdd * 100).toFixed(2)}%`
};
const UP = '#ff6b6b', DN = '#5b9dff', LIME = '#c6f36d', AMB = '#f2c14e', SKY = '#7cc4fa', PUR = '#b9a3ff', GRID = '#22272a', SUB = '#9aa4ab';
const f = (x) => Math.round(x * 10) / 10;

function priceChart({ W = 900, H = 400, markers = [], measure = false } = {}) {
  const top = 10, ph = H - 90, vTop = H - 70;
  const hi = Math.max(...C.map((x) => x.h)), lo = Math.min(...C.map((x) => x.l));
  const y = (v) => f(top + ((hi - v) / (hi - lo)) * (ph - top));
  const step = (W - 60) / N, x = (i) => f(i * step + step / 2);
  const line = (arr, col, w = 1.5) => `<polyline fill="none" stroke="${col}" stroke-width="${w}" points="${arr.map((v, i) => (v == null ? '' : `${x(i)},${y(v)}`)).join(' ').trim()}"/>`;
  const bbU = S20.map((m, i) => (m == null ? null : m + 2 * SD[i])), bbL = S20.map((m, i) => (m == null ? null : m - 2 * SD[i]));
  const band = `<polygon fill="${PUR}" fill-opacity="0.08" points="${bbU.map((v, i) => (v == null ? '' : `${x(i)},${y(v)}`)).join(' ')} ${bbL.map((v, i) => (v == null ? '' : `${x(i)},${y(v)}`)).reverse().join(' ')}"/>`;
  const grid = [0.2, 0.4, 0.6, 0.8].map((t) => { const v = hi - (hi - lo) * t; return `<line x1="0" x2="${W - 60}" y1="${y(v)}" y2="${y(v)}" stroke="${GRID}"/><text x="${W - 54}" y="${y(v) + 3}" font-size="10" fill="${SUB}">${v.toFixed(1)}</text>`; }).join('');
  const candles = C.map((k, i) => { const col = k.c >= k.o ? UP : DN; return `<line x1="${x(i)}" x2="${x(i)}" y1="${y(k.h)}" y2="${y(k.l)}" stroke="${col}"/><rect x="${f(x(i) - step * 0.32)}" y="${y(Math.max(k.o, k.c))}" width="${f(step * 0.64)}" height="${Math.max(1, f(Math.abs(y(k.o) - y(k.c))))}" fill="${col}"/>`; }).join('');
  const vmax = Math.max(...C.map((k) => k.v));
  const vol = C.map((k, i) => `<rect x="${f(x(i) - step * 0.32)}" y="${f(H - 20 - (k.v / vmax) * 50)}" width="${f(step * 0.64)}" height="${f((k.v / vmax) * 50)}" fill="${k.c >= k.o ? UP : DN}" fill-opacity="0.35"/>`).join('');
  const warm = `<rect x="0" y="${top}" width="${f(49 * step)}" height="${ph - top}" fill="url(#hatch)"/><text x="8" y="${top + 14}" font-size="11" fill="${SUB}">워밍업 · SMA 50 값 없음 (null)</text>`;
  const avg = 487.2;
  const avgLine = `<line x1="0" x2="${W - 60}" y1="${y(avg)}" y2="${y(avg)}" stroke="${LIME}" stroke-dasharray="5 4"/><rect x="${W - 60}" y="${y(avg) - 9}" width="60" height="18" rx="3" fill="${LIME}"/><text x="${W - 56}" y="${y(avg) + 4}" font-size="10" fill="#10140a">평단 ${avg}</text>`;
  const last = C[N - 1].c;
  const lastTag = `<rect x="${W - 60}" y="${y(last) - 9}" width="60" height="18" rx="3" fill="${last >= C[N - 2].c ? UP : DN}"/><text x="${W - 56}" y="${y(last) + 4}" font-size="10" fill="#0e1011">${last.toFixed(2)}</text>`;
  const meas = measure ? (() => { const a = MA, b = MB; const ya = y(C[a].c), yb = y(C[b].c); return `<rect x="${x(a)}" y="${Math.min(ya, yb)}" width="${f(x(b) - x(a))}" height="${f(Math.abs(yb - ya))}" fill="${SKY}" fill-opacity="0.12" stroke="${SKY}"/><text x="${x(a) + 6}" y="${Math.min(ya, yb) - 6}" font-size="11" fill="${SKY}">${V.mPct} · ${V.mBars}봉</text>`; })() : '';
  const mk = markers.map(([i, n]) => `<circle cx="${x(i)}" cy="${f(y(C[i].l) + 16)}" r="9" fill="${PUR}"/><text x="${x(i) - 3.5}" y="${f(y(C[i].l) + 20)}" font-size="11" font-weight="700" fill="#14102a">${n}</text>`).join('');
  const xs = [0, 30, 60, 89].map((i, k) => `<text x="${x(i)}" y="${H - 4}" font-size="10" fill="${SUB}">${['08-01', '09-12', '10-24', '12-19'][k]}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="VOO 일봉 캔들 차트, 이동평균과 볼린저 밴드, 거래량" style="display:block;width:100%;height:${H}px">
<defs><pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="#3a4348" stroke-width="2"/></pattern></defs>
${warm}${grid}${band}${line(S20, AMB)}${line(S50, SKY)}${candles}${vol}${avgLine}${lastTag}${meas}${mk}${xs}
</svg>`;
}

function rsiChart(W = 900, H = 96) {
  const step = (W - 60) / N, x = (i) => f(i * step + step / 2), y = (v) => f(6 + ((100 - v) / 100) * (H - 12));
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="RSI 14 보조 차트" style="display:block;width:100%;height:${H}px">
<rect x="0" y="${y(70)}" width="${W - 60}" height="${f(y(30) - y(70))}" fill="${PUR}" fill-opacity="0.07"/>
<line x1="0" x2="${W - 60}" y1="${y(70)}" y2="${y(70)}" stroke="#3a4145" stroke-dasharray="4 4"/><line x1="0" x2="${W - 60}" y1="${y(30)}" y2="${y(30)}" stroke="#3a4145" stroke-dasharray="4 4"/>
<text x="${W - 54}" y="${y(70) + 3}" font-size="10" fill="${SUB}">70</text><text x="${W - 54}" y="${y(30) + 3}" font-size="10" fill="${SUB}">30</text>
<rect x="0" y="0" width="${f(14 * step)}" height="${H}" fill="url(#hatch)"/>
<polyline fill="none" stroke="${PUR}" stroke-width="1.5" points="${RSI.map((v, i) => (v == null ? '' : `${x(i)},${y(v)}`)).join(' ').trim()}"/>
</svg>`;
}

function equity(W = 860, H = 220) {
  let e = 100, b = 100, peak = 100; const E = [], B = [], D = [];
  for (let i = 1; i < N; i++) { const ret = closes[i] / closes[i - 1] - 1; b *= 1 + ret; e *= 1 + (RSI[i - 1] != null && RSI[i - 1] < 55 ? ret * 1.1 : ret * 0.3); peak = Math.max(peak, e); E.push(e); B.push(b); D.push((e / peak - 1) * 100); }
  const all = [...E, ...B], hi = Math.max(...all), lo = Math.min(...all), eh = H - 70;
  const x = (i) => f((i / (E.length - 1)) * (W - 50)), y = (v) => f(8 + ((hi - v) / (hi - lo)) * (eh - 16));
  const dmin = Math.min(...D), dy = (v) => f(eh + 8 + (v / dmin) * 52);
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="자산 곡선과 낙폭" style="display:block;width:100%;height:${H}px">
<line x1="0" x2="${W - 50}" y1="${y(100)}" y2="${y(100)}" stroke="${GRID}"/>
<polyline fill="none" stroke="#5f6a70" stroke-width="1.5" stroke-dasharray="5 4" points="${B.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>
<polyline fill="none" stroke="${LIME}" stroke-width="2" points="${E.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>
<text x="${W - 46}" y="${y(E.at(-1)) + 4}" font-size="10" fill="${LIME}">전략</text><text x="${W - 46}" y="${y(B.at(-1)) + 4}" font-size="10" fill="${SUB}">보유</text>
<polygon fill="#ff9f43" fill-opacity="0.35" points="0,${eh + 8} ${D.map((v, i) => `${x(i)},${dy(v)}`).join(' ')} ${x(D.length - 1)},${eh + 8}"/>
<text x="4" y="${H - 4}" font-size="10" fill="${SUB}">낙폭</text>
</svg>`;
}

// ---------- shared chrome ----------
const HELMET = `<style>
body{margin:0;font-family:Inter,"Apple SD Gothic Neo","Noto Sans KR",system-ui,sans-serif;color:#eef1f1;background:#0e1011;font-size:13px}
a{color:#b9a3ff}a:hover{color:#d9cfff}
.pn{background:#16191b;border:1px solid #262b2e;border-radius:12px;min-width:0;display:flex;flex-direction:column}
.kpi{padding:14px 16px;gap:10px}.big{font-size:26px;font-weight:600;letter-spacing:-0.01em}.ic{display:inline-flex;width:24px;height:24px;border-radius:7px;background:#1b1f21;border:1px solid #2f3538;align-items:center;justify-content:center;color:#9aa4ab}
.dl{font-size:11px;padding:2px 7px;border-radius:999px;background:rgba(255,107,107,0.14)}.dl.dn{background:rgba(91,157,255,0.14)}
.seg{display:inline-flex;padding:2px;border-radius:8px;background:#1b1f21;border:1px solid #2f3538}.seg button{min-height:26px;padding:0 10px;border:0;border-radius:6px;background:none;color:#9aa4ab;font:inherit;font-size:12px}.seg button.on{background:#2f3538;color:#eef1f1}
.st{display:inline-flex;align-items:center;gap:6px;font-size:11px;padding:2px 8px;border-radius:999px;background:#1b1f21;color:#eef1f1}.st i{width:6px;height:6px;border-radius:50%;display:inline-block}
.hd{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid #262b2e;font-size:12px;color:#9aa4ab}
.hd b{color:#eef1f1;font-weight:600}
.s{color:#9aa4ab;font-size:12px;margin:0}
.num{font-variant-numeric:tabular-nums}
.kv{display:flex;justify-content:space-between;gap:8px;padding:4px 12px;font-size:12px;font-variant-numeric:tabular-nums}
.kv span:first-child{color:#9aa4ab}
.pill{display:inline-flex;align-items:center;min-height:30px;padding:0 10px;border-radius:6px;border:1px solid #2f3538;background:#1b1f21;color:#eef1f1;font:inherit;font-size:12px;text-decoration:none}
.pill.on{background:#eef1f1;color:#0e1011;border-color:#eef1f1;font-weight:600}
.tab{min-height:34px;padding:0 12px;border:0;background:none;color:#9aa4ab;font:inherit;font-size:12px;border-bottom:2px solid transparent}
.tab.on{color:#eef1f1;border-bottom-color:#eef1f1}
.lk{display:inline-flex;width:16px;height:16px;border-radius:4px;font-size:10px;font-weight:700;align-items:center;justify-content:center;color:#0e1011}
.up{color:#ff6b6b}.dn{color:#5b9dff}
.ai{background:#1c1830;border:1px solid #4a3f7a}
.chip{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;background:#241f3d;color:#d9cfff;font-size:11px}
</style>`;

const page = (title, body, h = 900) => `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
${HELMET}
</helmet>
${body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":1440,"height":${h}}}'>
class Component extends DCLogic {
renderVals() {
return {};
}
}
</script>
</body>
</html>
`;

const SPK = '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M5 0L6.2 3.8L10 5L6.2 6.2L5 10L3.8 6.2L0 5L3.8 3.8Z" fill="currentColor"/></svg>';
const ICO = {
  wallet: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="1.5" y="3.5" width="13" height="10" rx="2"/><path d="M10.5 8.5h4"/></svg>',
  globe: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M1.5 8h13M8 1.5c2 2.2 2 10.8 0 13M8 1.5c-2 2.2-2 10.8 0 13"/></svg>',
  flag: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M3 14.5V2M3 2.5h9l-2 3 2 3H3"/></svg>',
  trend: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M1.5 12l4-4 3 3 6-6M10.5 5h4v4"/></svg>',
  down: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M1.5 4l4 4 3-3 6 6M10.5 11h4V7"/></svg>',
  gauge: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M2 11a6 6 0 1 1 12 0M8 11l3-4"/></svg>'
};
const spark = (sd, up = true, w = 88, h = 26) => {
  let z = sd, v = 10; const pts = [];
  for (let i = 0; i < 16; i++) { z = (z * 1103515245 + 12345) % 2147483648; v += (z / 2147483648 - 0.5) * 3 + (up ? 0.5 : -0.5); pts.push(v); }
  const hi = Math.max(...pts), lo = Math.min(...pts);
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline fill="none" stroke="${up ? UP : DN}" stroke-width="1.5" points="${pts.map((p, i) => `${f(i * (w / 15))},${f(h - 2 - ((p - lo) / (hi - lo || 1)) * (h - 4))}`).join(' ')}"/></svg>`;
};
const delta = (t) => `<span class="dl num ${t.startsWith('-') ? 'dn' : 'up'}">${t}</span>`;
const seg = (items, on = 0, label = '') => `<div class="seg" role="group" aria-label="${label}">${items.map((t, i) => `<button class="${i === on ? 'on' : ''}">${t}</button>`).join('')}</div>`;
const kpi = ({ icon = 'trend', label, value, unit = '', d = '', sp = '', right = '', style = '' }) => `<section class="pn kpi" style="flex:1 1 200px;${style}"><div style="display:flex;align-items:center;gap:8px"><span class="ic">${ICO[icon]}</span><span class="s">${label}</span><span style="flex:1"></span>${right}</div><div style="display:flex;align-items:flex-end;gap:8px;flex-wrap:wrap"><span class="big num">${value}</span>${unit ? `<span class="s" style="padding-bottom:5px">${unit}</span>` : ''}${d ? `<span style="padding-bottom:5px">${delta(d)}</span>` : ''}<span style="flex:1"></span>${sp}</div></section>`;
const st = (t, c) => `<span class="st"><i style="background:${c}"></i>${t}</span>`;
const OK = '#6fdc9c', WARN = AMB, BAD = '#ff8a65';
const shareBar = (parts, ticks = 72) => {
  const total = parts.reduce((a, q) => a + q[1], 0); const cells = [];
  for (let i = 0; i < ticks; i++) { const pos = ((i + 0.5) / ticks) * total; let k = 0, acc = 0; while (k < parts.length - 1 && pos > acc + parts[k][1]) { acc += parts[k][1]; k++; } cells.push(`<span style="flex:1;height:24px;border-radius:2px;background:${parts[k][2]}"></span>`); }
  return `<div style="display:flex;gap:2px" role="img" aria-label="${parts.map((q) => `${q[0]} ${q[1]}%`).join(', ')}">${cells.join('')}</div>`;
};
const gauge = (v, label) => { const RR = 30, CC = 2 * Math.PI * RR; return `<svg viewBox="0 0 80 80" width="80" height="80" role="img" aria-label="${label} ${v}점"><circle cx="40" cy="40" r="${RR}" fill="none" stroke="#2f3538" stroke-width="7"/><circle cx="40" cy="40" r="${RR}" fill="none" stroke="${AMB}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${f((CC * v) / 100)} ${f(CC)}" transform="rotate(-90 40 40)"/><text x="40" y="46" text-anchor="middle" font-size="19" font-weight="700" fill="#eef1f1">${v}</text></svg>`; };
const TEMPLATES = [['Check', '점검'], ['Terminal', '차트'], ['Backtest', '백테스트'], ['AIIsland', '리서치']];
const topbar = (active) => `<header style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;min-height:48px;padding:0 14px;border-bottom:1px solid #262b2e;background:#121516">
<strong style="font-size:15px;letter-spacing:0.02em">PBai</strong>
<nav aria-label="템플릿" style="display:flex;gap:4px;padding:3px;border-radius:8px;background:#1b1f21">${TEMPLATES.map(([f, l]) => `<a href="${f}.dc.html" class="pill ${f === active ? 'on' : ''}" style="border:0">${l}</a>`).join('')}</nav>
<span style="width:1px;height:22px;background:#262b2e"></span>
<button class="pill"><span class="lk" style="background:#c6f36d">A</span>&nbsp;VOO · Vanguard S&amp;P 500</button>
<div class="seg" role="group" aria-label="주기">${['1D', '1W', '1M'].map((t, i) => `<button class="${i === 0 ? 'on' : ''}">${t}</button>`).join('')}</div>
<a href="Indicators.dc.html" class="pill">지표</a><a href="Compare.dc.html" class="pill">비교</a><a href="Terminal.dc.html" class="pill">측정</a>
<div style="flex:1 1 20px"></div>
<span class="pill" style="border-color:#5b4a1d;color:#f2c14e">MOCK · 12-19 종가</span>
<button class="pill" style="min-width:180px;color:#9aa4ab">⌘K  종목 · 화면 · 질문</button>
</header>`;

const watch = `<section class="pn" style="flex:0 0 232px" aria-label="관심종목">
<div class="hd"><b>관심종목</b><span class="lk" style="background:#c6f36d">A</span><span style="flex:1"></span>연동</div>
${[['미국 트랙'], ['VOO', V.c, V.chg.split(' · ')[1].replace('%', ''), 1], ['SPY', '558.12', '+0.61'], ['QQQ', '489.03', '-0.32'], ['국내 트랙'], ['360750', '19,265', '+0.42'], ['005930', '71,300', '-1.10'], ['069500', '35,410', '+0.18']]
  .map(([s, pr, ch, on]) => (pr == null ? `<p class="s" style="padding:10px 12px 4px">${s}</p>` : `<div class="kv" style="padding:7px 12px;${on ? 'background:#1f2427;box-shadow:inset 2px 0 0 #eef1f1' : ''}"><span style="color:#eef1f1">${s}</span><span>${pr} <span class="${ch.startsWith('-') ? 'dn' : 'up'}">${ch}%</span></span></div>`))
  .join('')}
<p class="s" style="padding:12px">같은 색 배지끼리 종목이 연동됨 · 배지 A의 종목을 바꾸면 차트·데이터 창·전략 테스터가 함께 바뀜</p>
</section>`;

const legend = `<div style="display:flex;flex-wrap:wrap;gap:12px;padding:8px 12px;font-size:12px" class="num">
<b>VOO · 1D</b><span class="s">시 ${V.o} 고 ${V.h} 저 ${V.l} 종 <span class="${last.c >= C[N - 2].c ? 'up' : 'dn'}">${V.c}</span></span>
<span style="color:${AMB}">SMA 20 ${V.s20}</span><span style="color:${SKY}">SMA 50 ${V.s50}</span><span style="color:${PUR}">BB 20 2</span><span style="color:${LIME}">평균단가 487.20 (+${V.avgPct})</span>
</div>`;

const dataWin = `<section class="pn" style="flex:0 0 260px" aria-label="데이터 창">
<div class="hd"><b>데이터 창</b><span style="flex:1"></span>12-19</div>
${[['시가', V.o], ['고가', V.h], ['저가', V.l], ['종가', V.c], ['등락', V.chg], ['거래량', '4.21M']].map(([a, b]) => `<div class="kv"><span>${a}</span><span>${b}</span></div>`).join('')}
<div class="hd" style="border-top:1px solid #262b2e;margin-top:6px"><b>지표 값</b><span style="flex:1"></span>서버 계산</div>
${[['SMA 20', V.s20], ['SMA 50', V.s50], ['BB 상단 · 하단', V.bb], ['RSI 14', V.rsi], ['ATR 14', '6.92'], ['MACD 12 26 9', '2.31 · 1.87']].map(([a, b]) => `<div class="kv"><span>${a}</span><span>${b}</span></div>`).join('')}
<div class="hd" style="border-top:1px solid #262b2e;margin-top:6px"><b>측정 · 10-28 ~ 12-04</b></div>
${[['구간 수익률', V.mPct], ['봉 수', String(V.mBars)], ['구간 최대 낙폭', V.mDd], ['연환산 변동성', '13.8%']].map(([a, b]) => `<div class="kv"><span>${a}</span><span>${b}</span></div>`).join('')}
<div style="padding:12px;display:flex;flex-direction:column;gap:6px;margin-top:auto"><button class="pill">계산 근거 보기</button><button class="pill on">근거 노트에 기록</button></div>
</section>`;

const dockTabs = (on) => `<div role="tablist" style="display:flex;gap:4px;padding:0 8px;border-bottom:1px solid #262b2e">${['전략 테스터', '스크리너', '보유 연동', '근거 노트', '알림 2'].map((t, i) => `<button role="tab" class="tab ${i === on ? 'on' : ''}">${t}</button>`).join('')}<span style="flex:1"></span><button class="tab">접기</button></div>`;

const miniTester = `<div style="display:flex;flex-wrap:wrap;gap:8px;padding:8px">
${[['trend', '순수익률', '+14.2%', '+3.9%p', 1], ['down', '최대 낙폭', '-6.8%', '', 0], ['flag', '승률', '58%', '', 1], ['gauge', '샤프', '1.21', '', 1]].map(([i, l, v, d, u], k) => kpi({ icon: i, label: l, value: v, d, sp: spark(11 + k, !!u), style: 'background:#121516' })).join('')}
</div>
<p class="s" style="padding:6px 14px 10px">RSI 14 &lt; 30 매수 · &gt; 70 매도 · 수수료 0.015% · 2025-08-01 ~ 2026-12-19 · 표본 12회는 적음</p>`;

const chartArea = (opts) => `<section class="pn" style="flex:999 1 560px" aria-label="차트">
${legend}
<div style="position:relative">${priceChart(opts)}</div>
<div style="border-top:1px solid #262b2e"><p class="s num" style="padding:4px 12px;color:${PUR}">RSI 14 · ${V.rsi}</p>${rsiChart()}</div>
<p class="s" style="padding:6px 12px;border-top:1px solid #262b2e">차트 엔진 TradingView Lightweight Charts · 지표는 서버가 계산하고 화면은 그리기만 함</p>
</section>`;

const files = {};
files['Terminal.dc.html'] = page('차트 터미널', `<div style="min-height:900px;display:flex;flex-direction:column">
${topbar('Terminal')}
<div style="flex:1;display:flex;flex-direction:column;gap:8px;padding:8px">
<div style="display:flex;flex-wrap:wrap;gap:8px">${watch}${chartArea({ measure: true, H: 470 })}${dataWin}</div>
<section class="pn" aria-label="하단 도크">${dockTabs(0)}${miniTester}</section>
</div>
</div>`);

files['Backtest.dc.html'] = page('백테스트', `<div style="min-height:900px;display:flex;flex-direction:column">
${topbar('Backtest')}
<div style="flex:1;display:flex;flex-wrap:wrap;gap:8px;padding:8px">
<section class="pn" style="flex:0 0 300px" aria-label="전략 설정">
<div class="hd"><b>전략</b><span style="flex:1"></span>RSI 역추세 v2</div>
<div style="padding:12px;display:flex;flex-direction:column;gap:8px">
<label class="s">말로 설명하기<textarea rows="3" style="display:block;width:100%;box-sizing:border-box;margin-top:4px;background:#0e1011;color:#eef1f1;border:1px solid #2f3538;border-radius:6px;font:inherit;padding:8px">RSI가 30 아래로 내려가면 사고, 70을 넘으면 판다</textarea></label>
<p class="s">아래 규칙으로 바뀜 · 규칙이 원본</p>
${[['진입', 'RSI(14) < 30'], ['청산', 'RSI(14) > 70'], ['손절', '진입가 대비 -8%'], ['비용', '수수료 0.015% · 슬리피지 0.05%'], ['기간', '2025-08-01 ~ 2026-12-19'], ['시작 자본', '10,000,000원']].map(([a, b]) => `<div style="display:flex;gap:8px;align-items:center;padding:8px;border-radius:6px;background:#1b1f21"><span class="s" style="flex:0 0 64px">${a}</span><span class="num">${b}</span></div>`).join('')}
<div style="display:flex;gap:6px;flex-wrap:wrap"><button class="pill">규칙 추가</button><button class="pill on">다시 계산</button></div>
</div>
</section>
<div style="flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:8px">
<section class="pn"><div class="hd"><b>자산 곡선</b><span style="color:${LIME}">— 전략</span><span>- - 매수 후 보유</span><span style="flex:1"></span>로그 눈금 · 원화 환산</div><div style="padding:8px 12px">${equity()}</div></section>
<div style="display:flex;flex-wrap:wrap;gap:8px">
${kpi({ icon: 'trend', label: '순수익률', value: '+14.2', unit: '%', d: '+3.9%p 보유 대비', sp: spark(21, true) })}
${kpi({ icon: 'down', label: '최대 낙폭', value: '-6.8', unit: '%', d: '-4.1%p 보유 대비', sp: spark(23, false) })}
${kpi({ icon: 'gauge', label: '샤프 · 소르티노', value: '1.21', unit: '· 1.88', sp: spark(25, true) })}
</div>
<div style="display:flex;flex-wrap:wrap;gap:8px">
<section class="pn" style="flex:1 1 300px"><div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr))">
${[['CAGR', '+10.4%'], ['승률', '58%'], ['수익 팩터', '1.74'], ['거래 수', '12'], ['평균 보유', '9.3일'], ['노출 시간', '31%']].map(([a, b]) => `<div style="padding:10px 14px;border-right:1px solid #262b2e;border-bottom:1px solid #262b2e"><p class="s">${a}</p><p class="num" style="margin:2px 0 0;font-size:16px;font-weight:600">${b}</p></div>`).join('')}
</div></section>
<section class="pn" style="flex:1 1 360px" aria-label="월별 수익률"><div class="hd"><b>월별 수익률</b><span style="flex:1"></span>${seg(['전략', '보유'], 0, '대상')}</div>
<div style="padding:10px 12px;display:grid;grid-template-columns:40px repeat(12,minmax(0,1fr));gap:3px;font-size:10px;color:#9aa4ab">
<span></span>${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => `<span style="text-align:center">${m}</span>`).join('')}
${[['2025', [null, null, null, null, null, null, null, 1.2, -2.1, 0.4, 3.3, 1.1]], ['2026', [0.8, -1.4, 2.6, 1.9, -0.6, 2.2, 0.3, -3.0, 1.7, 2.9, 1.4, 0.9]]].map(([y, ms]) => `<span style="align-self:center">${y}</span>${ms.map((v) => (v == null ? '<span style="height:22px;border-radius:4px;background:repeating-linear-gradient(45deg,#1b1f21 0 4px,#16191b 4px 8px)"></span>' : `<span title="${v}%" style="height:22px;border-radius:4px;background:${v >= 0 ? `rgba(255,107,107,${0.15 + Math.min(v, 3.5) / 5})` : `rgba(91,157,255,${0.15 + Math.min(-v, 3.5) / 5})`}"></span>`)).join('')}`).join('')}
</div><p class="s" style="padding:0 12px 10px">빗금 = 기간 밖 · 진할수록 큰 등락</p></section>
</div>
<section class="pn"><div class="hd"><b>거래 목록</b><span style="flex:1"></span>12건</div>
<div class="kv" style="color:#9aa4ab"><span>#</span><span style="flex:1;padding-left:16px">진입 → 청산</span><span>손익</span></div>
${[['12', '11-03 489.2 → 11-24 512.0', '+4.66%'], ['11', '09-29 478.4 → 10-21 497.9', '+4.08%'], ['10', '09-02 492.7 → 09-15 453.3 (손절)', '-8.00%'], ['9', '08-12 481.0 → 08-27 494.6', '+2.83%']].map(([a, b, c]) => `<div class="kv"><span>${a}</span><span style="flex:1;padding-left:16px;color:#eef1f1">${b}</span><span class="${c.startsWith('-') ? 'dn' : 'up'}">${c}</span></div>`).join('')}
</section>
</div>
<section class="pn" style="flex:0 0 280px" aria-label="결과 검토">
<div class="hd"><b>결과 검토</b><span class="chip">${SPK}AI 해석</span></div>
<div style="padding:12px;display:flex;flex-direction:column;gap:8px">
<div class="ai" style="border-radius:8px;padding:10px"><p style="margin:0 0 4px;font-weight:600">표본이 적음</p><p class="s">거래 12회라 승률 58%의 신뢰 구간이 넓음. 기간을 늘려 다시 보길 권함.</p></div>
<div class="ai" style="border-radius:8px;padding:10px"><p style="margin:0 0 4px;font-weight:600">과최적화 점검</p><p class="s">RSI 28·32로 바꿔도 순수익률 +11~+15%로 안정적.</p></div>
<div style="border:1px solid #5b4a1d;background:#221c0e;border-radius:8px;padding:10px"><p style="margin:0 0 4px;font-weight:600;color:#f2c14e">자료 품질</p><p class="s">MOCK 일봉 · 배당 미반영 · 원화 환산은 12-19 환율 1건</p></div>
<button class="pill on">근거 노트에 기록</button><button class="pill">차트에 거래 표시</button>
</div>
</section>
</div>
</div>`);

files['AIIsland.dc.html'] = page('리서치 · AI 아일랜드', `<div style="min-height:900px;display:flex;flex-direction:column;position:relative">
${topbar('AIIsland')}
<div style="flex:1;display:flex;flex-wrap:wrap;gap:8px;padding:8px;padding-bottom:240px">${watch}${chartArea({ markers: [[22, 1], [55, 2], [78, 3]] })}</div>
<section class="ai" aria-label="AI 아일랜드" style="position:absolute;left:50%;transform:translateX(-50%);bottom:16px;width:min(760px,94%);border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,0.5);display:flex;flex-direction:column">
<div class="hd" style="border-color:#4a3f7a"><b>AI 아일랜드</b><span class="chip">${SPK}리서치 담당</span><span class="chip">${SPK}검토 담당</span><span style="flex:1"></span>⌘J · 비용 이번 달 12%</div>
<div style="padding:12px 14px;display:flex;flex-direction:column;gap:8px">
<p style="margin:0;color:#9aa4ab">나 · VOO에서 RSI가 30 아래로 간 뒤 20일 수익은 어땠어?</p>
<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:#141022;border:1px solid #3a3160"><b style="font-size:12px">실행 전 확인</b><span class="s">유료 모델 호출 · 예상 ₩120 · 이번 달 한도의 0.4%</span><span style="flex:1"></span>${seg(['이번 한 번', '이 세션', '항상'], 0, '허용 범위')}${st('허용됨', OK)}</div>
<p style="margin:0;line-height:1.6">지난 252봉 중 3번 있었고, 20일 뒤 평균 <b class="up num">+3.1%</b>였습니다. 차트의 ① ② ③이 그 시점입니다. 다만 ②는 시작일이 배당락과 겹쳐 가격만 보면 과소평가됩니다.</p>
<div style="display:flex;gap:6px;flex-wrap:wrap"><span class="chip">근거 · MOCK 일봉 252개</span><span class="chip">RSI 14 · 서버 계산</span><span class="chip">이견 · 표본 3회는 통계로 부족</span></div>
<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
<button class="pill on">백테스트로 열기</button><button class="pill">근거 노트에 기록</button><button class="pill">차트 표시 지우기</button>
<span style="flex:1"></span>
<label style="flex:1 1 240px;display:flex"><input aria-label="이어서 질문" placeholder="이어서 질문" style="flex:1;min-height:32px;background:#0e1011;color:#eef1f1;border:1px solid #2f3538;border-radius:8px;padding:0 10px;font:inherit"></label>
</div>
</div>
</section>
</div>`);

// ---------- 점검 템플릿 ----------
const holdingsPanel = `<section class="pn" style="flex:0 0 280px" aria-label="보유">
<div class="hd"><b>보유</b><span class="lk" style="background:#c6f36d">A</span><span style="flex:1"></span>모의 계좌 0182</div>
<div class="kv" style="padding:10px 12px"><span>총평가</span><span style="font-size:16px;font-weight:600;color:#eef1f1">6,500,000원</span></div>
${[['국내 트랙 · 46.2%'], ['360750 · 원화 환노출 ETF', '38,883,100', '+3.1'], ['005930', '1,426,000', '-1.1'], ['원화 현금', '574,000', ''], ['미국 트랙 · 53.8%'], ['VOO', '2,563,000', '+5.2', 1], ['QQQ', '612,000', '-0.3'], ['달러 현금', '325,000', '']]
  .map(([s, v, ch, on]) => (v == null ? `<p class="s" style="padding:10px 12px 4px">${s}</p>` : `<div class="kv" style="padding:7px 12px;${on ? 'background:#1f2427;box-shadow:inset 2px 0 0 #eef1f1' : ''}"><span style="color:#eef1f1">${s}</span><span>${v} ${ch ? `<span class="${ch.startsWith('-') ? 'dn' : 'up'}">${ch}%</span>` : ''}</span></div>`))
  .join('')}
<p class="s" style="padding:12px">행을 고르면 차트가 그 종목으로 바뀜 (배지 A 연동)</p>
</section>`;
const PARTS = [['미국 직접투자', 45.7, SKY, '2,970,500원'], ['달러 예수금', 7.9, '#4f7fd0', '513,500원'], ['원화 환노출 ETF', 17.0, PUR, '1,105,000원'], ['원화 자산', 29.4, '#3d4448', '1,911,000원']];
const exposureBars = `<section class="pn" aria-label="자산 구성과 달러 노출"><div class="hd"><b>자산 구성 · 달러 노출</b><span class="num" style="color:#eef1f1;font-size:14px;font-weight:600">70.6%</span><span style="flex:1"></span>${seg(['원본', '360750 환헤지 가정'], 0, '가정')}</div>
<div style="padding:12px;display:flex;flex-direction:column;gap:10px">
${shareBar(PARTS)}
<div>${PARTS.map(([l, v, c, amt], i) => `<div class="kv" style="padding:5px 0"><span style="display:flex;align-items:center;gap:8px;color:#eef1f1"><i style="width:8px;height:8px;border-radius:50%;background:${c};display:inline-block"></i>${l}${i < 3 ? '<span class="s">· 달러 노출</span>' : ''}</span><span>${amt}<span class="s" style="display:inline-block;width:56px;text-align:right">${v.toFixed(1)}%</span></span></div>`).join('')}</div>
<p class="s">미국 직투 45.7%와 달러 노출 70.6%는 포함하는 자산이 다름 · 칸을 누르면 오른쪽에 구성 행</p></div></section>`;
files['Check.dc.html'] = page('점검 템플릿', `<div style="min-height:900px;display:flex;flex-direction:column">
${topbar('Check')}
<div style="flex:1;display:flex;flex-wrap:wrap;gap:8px;padding:8px">
${holdingsPanel}
<div style="flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:8px">
<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"><b>지난 점검 12-13 이후</b><span class="s">바뀐 수치 3 · 확인 안 한 항목 1</span><span style="flex:1"></span>${seg(['12-13 대비', '1주', '1달'], 0, '비교 기준')}<button class="pill">점검 종료</button></div>
<div style="display:flex;flex-wrap:wrap;gap:8px">
${kpi({ icon: 'wallet', label: '총평가', value: '6,500,000', unit: '원', d: '+1.8%', sp: spark(3, true) })}
${kpi({ icon: 'globe', label: '미국 트랙 비중', value: '53.8', unit: '%', d: '+2.1%p', sp: spark(5, true) })}
${kpi({ icon: 'flag', label: '다시 볼 일', value: '1', unit: '건', right: st('주의', WARN) })}
</div>
<section class="pn" aria-label="차트">${legend}${priceChart({ H: 280 })}</section>
${exposureBars}
</div>
<section class="pn" style="flex:0 0 280px" aria-label="다시 볼 일">
<div class="hd"><b>다시 볼 일</b><span style="flex:1"></span>근거 노트 2</div>
<div style="padding:12px;display:flex;flex-direction:column;gap:8px">
<div style="border:1px solid #2f3538;border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:4px"><div style="display:flex;gap:8px;align-items:center"><b style="flex:1">360750 환헤지 여부 확인</b>${st('주의', WARN)}</div><p class="s">12-13 보류 · 상품 설명을 확인하기 전까지 분류 유지</p></div>
<div style="border:1px solid #2f3538;border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:4px"><div style="display:flex;gap:8px;align-items:center"><b style="flex:1">적립금 배분 재검토</b>${st('대기', '#9aa4ab')}</div><p class="s">달러 예수금이 정상 조회되면 · 조건 미충족</p></div>
</div>
<div class="hd" style="border-top:1px solid #262b2e"><b>자료 품질</b></div>
<div style="display:flex;align-items:center;gap:12px;padding:10px 12px">${gauge(86, '자료 품질')}<div style="display:flex;flex-direction:column;gap:6px">${st('시세 · 정상', OK)}${st('예수금 · 정상', OK)}${st('환율 · 설정값', WARN)}</div></div>
<div class="hd" style="border-top:1px solid #262b2e"><b>선택한 원자료</b></div>
${[['종목', '360750'], ['수량', '320주'], ['평가액', '38,883,100원'], ['분류', '원화 환노출 ETF'], ['조회', '12-20 15:30 · MOCK']].map(([a, b]) => `<div class="kv"><span>${a}</span><span>${b}</span></div>`).join('')}
<div style="padding:12px;display:flex;flex-direction:column;gap:6px;margin-top:auto"><button class="pill on">판단 기록</button><button class="pill">당시 근거 열기</button></div>
</section>
</div>
</div>`);

// ---------- 지표 추가 ----------
const IND = [['이동평균 SMA · EMA', '추세'], ['볼린저 밴드', '변동성'], ['RSI', '모멘텀', 1], ['MACD', '모멘텀'], ['ATR', '변동성'], ['스토캐스틱', '모멘텀'], ['거래량 가중 평균 VWAP', '거래량'], ['상대 강도 · 다른 종목 대비', '비교'], ['내 평균단가 · 매수 시점', '내 계좌']];
files['Indicators.dc.html'] = page('지표 추가', `<div style="min-height:900px;display:flex;flex-direction:column;position:relative">
${topbar('Terminal')}
<div style="flex:1;display:flex;flex-wrap:wrap;gap:8px;padding:8px;opacity:0.35" aria-hidden="true">${watch}${chartArea({ H: 470 })}</div>
<section role="dialog" aria-label="지표 추가" style="position:absolute;left:50%;top:84px;transform:translateX(-50%);width:min(940px,94%);background:#16191b;border:1px solid #3a4348;border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,0.6);display:flex;flex-direction:column">
<div class="hd" style="padding:12px 16px"><b style="font-size:14px">지표 추가</b><span style="flex:1"></span><button class="pill" aria-label="닫기">Esc</button></div>
<div style="display:flex;flex-wrap:wrap;min-height:520px">
<nav aria-label="분류" style="flex:0 0 160px;padding:12px;display:flex;flex-direction:column;gap:4px;border-right:1px solid #262b2e">
${['전체', '추세', '모멘텀', '변동성', '거래량', '비교', '내 계좌', '저장한 설정'].map((t, i) => `<a href="#" class="pill ${i === 2 ? 'on' : ''}" style="border:0;background:${i === 2 ? '' : 'none'}">${t}</a>`).join('')}
</nav>
<div style="flex:1 1 300px;padding:12px;display:flex;flex-direction:column;gap:6px;border-right:1px solid #262b2e">
<label style="display:flex"><input type="search" aria-label="지표 찾기" placeholder="지표 찾기 · 예: rsi, 볼린저" style="flex:1;min-height:36px;background:#0e1011;color:#eef1f1;border:1px solid #2f3538;border-radius:8px;padding:0 10px;font:inherit"></label>
${IND.map(([n, c, on]) => `<div class="kv" style="padding:9px 10px;border-radius:6px;${on ? 'background:#1f2427;box-shadow:inset 2px 0 0 #eef1f1' : ''}"><span style="color:#eef1f1">${n}</span><span class="chip" style="background:#1f2427;color:#9aa4ab">${c}</span></div>`).join('')}
</div>
<div style="flex:1 1 320px;padding:14px;display:flex;flex-direction:column;gap:10px">
<p style="margin:0;font-weight:600;font-size:14px">RSI · 상대강도지수</p>
<p class="s">최근 N봉의 상승폭과 하락폭 비율. 70 이상은 과매수, 30 이하는 과매도로 흔히 읽음.</p>
${[['기간', '14'], ['값', '종가'], ['과매수 선', '70'], ['과매도 선', '30'], ['평활 방식', 'Wilder']].map(([a, b]) => `<label style="display:flex;align-items:center;gap:10px;font-size:12px"><span style="flex:0 0 80px;color:#9aa4ab">${a}</span><input value="${b}" style="flex:1;min-height:32px;background:#0e1011;color:#eef1f1;border:1px solid #2f3538;border-radius:6px;padding:0 8px;font:inherit"></label>`).join('')}
<div style="border:1px solid #262b2e;border-radius:8px;overflow:hidden">${rsiChart(420, 80)}</div>
<p class="s">처음 14봉은 값이 없음(빗금) · 계산은 서버, 결과는 일봉 저장소와 함께 캐시</p>
<div style="display:flex;gap:6px;margin-top:auto"><button class="pill">설정 저장</button><span style="flex:1"></span><a href="Terminal.dc.html" class="pill">취소</a><a href="Terminal.dc.html" class="pill on">차트에 추가</a></div>
</div>
</div>
</section>
</div>`);

// ---------- 비교 모드 ----------
seed = 31;
const SPY = [];
let q = 100;
for (let i = 0; i < N; i++) { q *= 1 + (i < 30 ? -0.002 : 0.004) + (r() - 0.5) * 0.016; SPY.push(q); }
function compareChart(W = 900, H = 420) {
  const START = 10;
  const voo = closes.map((v) => (v / closes[0] - 1) * 100);
  const vooC = closes.map((v, i) => (i < START ? null : (v / closes[START] - 1) * 100));
  const spy = SPY.map((v, i) => (i < START ? null : (v / SPY[START] - 1) * 100));
  const all = [...voo, ...vooC, ...spy].filter((v) => v != null), hi = Math.max(...all) + 1, lo = Math.min(...all) - 1;
  const step = (W - 60) / N, x = (i) => f(i * step + step / 2), y = (v) => f(10 + ((hi - v) / (hi - lo)) * (H - 40));
  const pl = (a, col, dash = '') => `<polyline fill="none" stroke="${col}" stroke-width="2" ${dash ? `stroke-dasharray="${dash}"` : ''} points="${a.map((v, i) => (v == null ? '' : `${x(i)},${y(v)}`)).join(' ').trim()}"/>`;
  const ticks = [-10, -5, 0, 5, 10, 15, 20, 25, 30, 35].filter((t) => t > lo && t < hi).map((t) => `<line x1="0" x2="${W - 60}" y1="${y(t)}" y2="${y(t)}" stroke="${t === 0 ? '#3a4348' : GRID}"/><text x="${W - 54}" y="${y(t) + 3}" font-size="10" fill="${SUB}">${t > 0 ? '+' : ''}${t}%</text>`).join('');
  return { svg: `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="VOO와 SPY 수익률 비교, 시작일 불일치 구간 표시" style="display:block;width:100%;height:${H}px">
<rect x="0" y="0" width="${f(START * step)}" height="${H - 24}" fill="#ff9f43" fill-opacity="0.12"/><text x="6" y="16" font-size="11" fill="#ffb877">SPY 자료 없음</text>
${ticks}${pl(voo, '#5f6a70', '5 4')}${pl(vooC, LIME)}${pl(spy, SKY)}
<text x="${W - 54}" y="${y(vooC.at(-1)) - 6}" font-size="10" fill="${LIME}">VOO</text><text x="${W - 54}" y="${y(spy.at(-1)) + 14}" font-size="10" fill="${SKY}">SPY</text>
<text x="${x(0)}" y="${H - 6}" font-size="10" fill="${SUB}">09-28</text><text x="${x(START)}" y="${H - 6}" font-size="10" fill="#ffb877">10-08 공통 시작</text><text x="${x(N - 8)}" y="${H - 6}" font-size="10" fill="${SUB}">12-19</text>
</svg>`, voo: voo.at(-1), vooC: vooC.at(-1), spy: spy.at(-1) };
}
const cmp = compareChart();
const pc = (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
files['Compare.dc.html'] = page('비교 모드', `<div style="min-height:900px;display:flex;flex-direction:column">
${topbar('AIIsland')}
<div style="flex:1;display:flex;flex-wrap:wrap;gap:8px;padding:8px">
<div style="flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:8px">
<section class="pn" style="flex-direction:row;flex-wrap:wrap;align-items:center;gap:10px;padding:10px 12px;border-color:#5b4a1d;background:#221c0e"><b style="color:#f2c14e">시작일이 다릅니다</b><span class="s" style="color:#e9d9b0">VOO 09-28 · SPY 10-08 · 이대로 비교하면 VOO가 10일 더 셈</span><span style="flex:1"></span><button class="pill on">공통 기간으로 맞추기</button><button class="pill">원래 비교 보기</button></section>
<section class="pn" aria-label="비교 차트"><div style="display:flex;flex-wrap:wrap;gap:12px;padding:8px 12px;font-size:12px"><b>% 눈금 · 1D</b><span style="color:${LIME}">— VOO 공통 기간</span><span style="color:#9aa4ab">- - VOO 원래</span><span style="color:${SKY}">— SPY</span><span style="flex:1"></span><span class="s">가격 변화만 · 배당 미포함</span></div>${cmp.svg}</section>
<section class="pn" aria-label="비교 표"><div class="hd"><b>기간별 변화율</b><span style="flex:1"></span>공통 표본 ${N - 10}개 · 표와 차트가 같은 표본</div>
<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr))">${[['', '원래 기간', '공통 기간', '차이'], ['VOO', pc(cmp.voo), pc(cmp.vooC), pc(cmp.voo - cmp.vooC)], ['SPY', '—', pc(cmp.spy), '—']].flat().map((t, i) => `<div class="num" style="padding:8px 12px;border-bottom:1px solid #262b2e;${i < 4 ? 'color:#9aa4ab;font-size:12px' : ''}">${t}</div>`).join('')}</div></section>
</div>
<section class="pn" style="flex:0 0 300px" aria-label="비교 설정">
<div class="hd"><b>비교 대상</b></div>
<div style="padding:12px;display:flex;flex-direction:column;gap:8px">
${[['#c6f36d', 'VOO', '기준'], ['#7cc4fa', 'SPY', '비교']].map(([c, s, t]) => `<div style="display:flex;align-items:center;gap:8px;padding:8px;border-radius:6px;background:#1b1f21"><span style="width:10px;height:10px;border-radius:2px;background:${c}"></span><b>${s}</b><span class="s">${t}</span></div>`).join('')}
<button class="pill">종목 추가</button>
<label style="display:flex;align-items:center;gap:6px;font-size:12px"><input type="checkbox">배당 포함 총수익률</label>
<label style="display:flex;align-items:center;gap:6px;font-size:12px"><input type="checkbox">내 계좌와 함께 보기</label>
</div>
<div class="hd" style="border-top:1px solid #262b2e"><b>AI 해석</b><span class="chip">${SPK}검토 담당</span></div>
<div style="padding:12px"><div class="ai" style="border-radius:8px;padding:10px"><p class="s" style="color:#d9cfff">원래 기간은 VOO만 10일을 더 셉니다. 그 10일의 하락이 VOO 수익률을 끌어내려 SPY와 바로 비교할 수 없습니다. 공통 기간의 숫자만 비교하세요.</p></div></div>
<div style="padding:12px;display:flex;flex-direction:column;gap:6px;margin-top:auto"><button class="pill on">공통 기간 비교만 기록</button></div>
</section>
</div>
</div>`);

for (const [n, s] of Object.entries(files)) writeFileSync(dir + n, s);

// ---------- canvas.json: add page 2 ----------
const cv = JSON.parse(readFileSync(dir + 'canvas.json', 'utf8'));
cv.pages = [{ id: 'flow', name: '1안 · 흐름 화면' }, { id: 'terminal', name: '2안 · 차트 터미널' }];
for (const b of Object.values(cv.boards)) b.page ??= 'flow';
for (const n of Object.values(cv.notes)) n.page ??= 'flow';
const add = (file, title, col) => {
  cv.boards[file] = { x: col * 1520, y: 0, w: 1440, h: 900, title, expand: 'fill', is_interactive: true, page: 'terminal' };
  if (!cv.order.includes(file)) cv.order.push(file);
};
add('Terminal.dc.html', '차트 템플릿 · 정량 기본', 0);
add('Backtest.dc.html', '백테스트 템플릿', 1);
add('AIIsland.dc.html', '리서치 템플릿 · AI 아일랜드', 2);
const add2 = (file, title, col) => {
  cv.boards[file] = { x: col * 1520, y: 1020, w: 1440, h: 900, title, expand: 'fill', is_interactive: true, page: 'terminal' };
  if (!cv.order.includes(file)) cv.order.push(file);
};
add2('Check.dc.html', '점검 템플릿 · 보유와 차트 연동', 0);
add2('Indicators.dc.html', '지표 추가 창', 1);
add2('Compare.dc.html', '비교 모드 · 공통 기간', 2);
cv.notes.t4 = { x: 0, y: -300, text: '2안 · 차트 터미널 (템플릿 + 연동 위젯 + AI 아일랜드)', kind: 'title1', maxW: 4480, page: 'terminal' };
cv.notes.i1 = {
  x: 4560, y: 0, w: 440, fill: 'purple', page: 'terminal',
  text: '아이디어\n1. 상단 템플릿: 점검 · 차트 · 백테스트 · 리서치. 같은 터미널, 위젯 배치만 다름\n2. 색 배지 연동: 같은 색 위젯은 같은 종목을 따라감\n3. 데이터 창: 십자선 값 + 지표 값 + 측정 결과, "계산 근거 보기"\n4. 워밍업 구간 빗금: 지표가 null인 구간을 숨기지 않음\n5. 평균단가 선: 내 보유가 차트 위에\n6. AI 아일랜드: 답의 숫자가 차트 ①②③과 근거 칩으로 이어짐\n7. 주문 버튼 없음 (읽기 전용)'
};
cv.notes.k1 = {"x": 4560, "y": 1020, "w": 440, "fill": "gray", "page": "terminal", "text": "Knowns UI에서 빌린 것\n- KPI 카드: 라벨 · 큰 숫자 · 변화 알약 · 스파크라인\n- Share Bar: 자산 구성과 달러 노출\n- 게이지 + 상태 칩: 자료 품질 점수\n- 히트맵 카드: 월별 수익률\n- Permission Request: 유료 분석 실행 전 확인\n- 세그먼트 컨트롤, 흰 기본 버튼, AI 반짝이\n\n코드로 가져올 때 무료/Pro 구분 확인"};
cv.launch = { view: 'canvas', page: 'terminal' };
writeFileSync(dir + 'canvas.json', JSON.stringify(cv, null, 1));
console.log(Object.entries(files).map(([n, s]) => `${n} ${s.length}`).join('\n'));
