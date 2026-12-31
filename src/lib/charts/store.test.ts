import { describe, expect, it } from 'vitest';
import type { Api, Chart, ChartLine } from '#lib/api/client.ts';
import { ChartStore, securityFrom } from './store.svelte.ts';

const chart = (code: string) => ({ code }) as Chart;
const ok = (code: string) => ({ data: chart(code), response: new Response() });
const fail = (status: number, detail: string) => ({ error: { detail }, response: new Response(null, { status }) });
type Call = (path: string, init: { params: { path: { code: string } } }) => Promise<unknown>;
const api = (GET: Call, POST: Call) => ({ GET, POST }) as unknown as Api;
const kr = (code: string) => ({ market: 'KR' as const, code, name: code });

describe('ChartStore', () => {
  it('sizes the initial page to the panel and prepends bars together with their study values', async () => {
    const page = (date: string) => ({
      response: new Response(),
      data: {
        barSetId: 'A', interval: 'day', totalBars: 2, bars: [{ date }],
        sma: [{ values: [date] }], indicators: [{ lines: [{ values: [date] }] }]
      }
    });
    const s = new ChartStore(api(async (path) => page(path.endsWith('/latest') ? '2026-01-05' : '2026-01-02'), async () => fail(500, 'unexpected')));
    s.width = 480;
    expect(s.initialLimit).toBe(162);
    s.width = 1600;
    expect(s.initialLimit).toBe(230);
    await s.select(kr('A'));
    await s.older(48);
    const dates = ['2026-01-02', '2026-01-05'];
    expect(s.data?.bars.map((b) => b.date)).toEqual(dates);
    expect(s.data?.sma[0]?.values).toEqual(dates);
    expect(s.data?.indicators[0]?.lines[0]?.values).toEqual(dates);
  });

  it('downloads only when nothing is stored', async () => {
    let posts = 0;
    const post: Call = async (_, i) => (posts++, ok(i.params.path.code));
    const stored = new ChartStore(api(async (_, i) => ok(i.params.path.code), post));
    await stored.select(kr('A'));
    expect([stored.data?.code, posts]).toEqual(['A', 0]);

    const empty = new ChartStore(api(async () => fail(404, 'none'), post));
    await empty.select(kr('B'));
    expect([empty.data?.code, posts, empty.error]).toEqual(['B', 1, '']);
  });

  it('does not download when reading the stored bars failed', async () => {
    let posts = 0;
    const s = new ChartStore(api(async () => fail(500, 'broken'), async () => (posts++, ok('A'))));
    await s.select(kr('A'));
    expect([s.data, s.error, s.busy, posts]).toEqual([null, 'broken', false, 0]);
  });

  it('drops an answer that arrives after another security was chosen', async () => {
    const release: Record<string, () => void> = {};
    const s = new ChartStore(
      api((_, i) => new Promise((r) => (release[i.params.path.code] = () => r(ok(i.params.path.code)))), async () => ok('X'))
    );
    const [a, b] = [s.select(kr('A')), s.select(kr('B'))];
    release.B!();
    await b;
    release.A!();
    await a;
    expect([s.security?.code, s.data?.code, s.busy]).toEqual(['B', 'B', false]);
  });

  it('keeps the chart when a refresh fails', async () => {
    const s = new ChartStore(api(async () => ok('A'), async () => fail(502, 'broker down')));
    await s.select(kr('A'));
    await s.refresh();
    expect([s.data?.code, s.error]).toEqual(['A', 'broker down']);
  });

  it('keeps what was deleted while an undo was on its way, and offers no line to another security', async () => {
    const [a, b] = ['1', '2'].map((price) => ({ id: price, kind: 'horizontal' as const, points: [{ date: '2026-01-05', price }] })) as [ChartLine, ChartLine];
    const lines = { data: { lines: [a, b] }, response: new Response() };
    let answer = () => {};
    const s = new ChartStore({
      GET: async (path: string) => (path.endsWith('/lines') ? lines : { data: { code: 'A', barSetId: 'A' }, response: new Response() }),
      DELETE: async () => lines,
      POST: () => new Promise((r) => (answer = () => r(lines))),
      PUT: () => new Promise((r) => (answer = () => r(lines)))
    } as unknown as Api);
    await s.select(kr('A'));
    await s.removeLine(a);
    const undo = s.restoreLine();
    await s.removeLine(b);
    answer();
    await undo;
    expect(s.before).toBe(b);
    const late = s.restoreLine();
    await s.select(kr('B'));
    answer();
    await late;
    expect(s.before).toBeNull();
  });
});

it('reads a security from layout params only when it is usable', () => {
  expect(securityFrom({ market: 'US', code: 'VOO' })).toEqual({ market: 'US', code: 'VOO', name: 'VOO' });
  for (const bad of [undefined, {}, { market: 'JP', code: '7203' }, { market: 'KR', code: 5930 }]) expect(securityFrom(bad)).toBeNull();
});
