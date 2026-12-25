import { expect, it, vi } from 'vitest';
import type { Api, Quote, WatchItem } from '#lib/api/client.ts';
import { arrange, sections, usableQuery, WatchlistStore, type Order } from './store.svelte.ts';

it('leaves off a syllable still being typed', () => {
  expect(['삼ㅅ', '삼성', 'ㅅ', ' voo ', '미국 s'].map(usableQuery)).toEqual(['삼', '삼성', '', 'voo', '미국 s']);
});

it('keeps only the newest search, also after clearing', async () => {
  const release: Record<string, () => void> = {};
  const GET = (_: string, i: { params: { query: { q: string } } }) => {
    const { q } = i.params.query;
    return new Promise((r) => (release[q] = () => r({ data: { matches: [], total: q.length }, response: new Response() })));
  };
  const s = new WatchlistStore({ GET } as unknown as Api);
  const [a, b] = [s.search('a'), s.search('bb')];
  release.bb!();
  await b;
  release.a!();
  await a;
  expect([s.result?.total, s.searching]).toEqual([2, false]);

  const c = s.search('ccc');
  await s.search('');
  release.ccc!();
  await c;
  expect([s.result, s.searching]).toEqual([null, false]);
});

it('offers undo only when the removal went through', async () => {
  const item = { market: 'US' as const, code: 'SPY', name: 'SPY', addedAt: '', group: '' };
  let up = false;
  const s = new WatchlistStore({
    GET: async () => ({ data: { groups: [], items: [item] }, response: new Response() }),
    DELETE: async () => (up ? { data: { groups: [], items: [] }, response: new Response() } : { error: { detail: 'down' }, response: new Response(null, { status: 500 }) }),
    POST: async () => ({ data: { asOf: '', quotes: [] }, response: new Response() }),
    PUT: async () => ({ data: { groups: [], items: [item] }, response: new Response() })
  } as unknown as Api);
  await s.open();
  await s.remove(item);
  expect([s.items?.length, s.removed, s.error]).toEqual([1, null, 'down']);
  up = true;
  await s.remove(item);
  expect([s.items?.length, s.removed]).toEqual([0, item]);
  await s.add(item);
  expect([s.has(item), s.removed]).toEqual([true, null]);
});

it('keeps old prices when a read fails, and reads again for an item added meanwhile', async () => {
  const item = { market: 'US' as const, code: 'SPY', name: 'SPY', addedAt: '', group: '' };
  let reads = 0;
  let up = true;
  let release = () => {};
  const s = new WatchlistStore({
    GET: async () => ({ data: { groups: [], items: [item] }, response: new Response() }),
    POST: (path: string) => {
      if (path.endsWith('/recent')) return Promise.resolve({ response: new Response(null, { status: 502 }) });
      reads++;
      const answer = up
        ? { data: { asOf: 'then', quotes: [{ market: 'US', code: 'SPY', last: '1' }] }, response: new Response() }
        : { error: { detail: 'down' }, response: new Response(null, { status: 502 }) };
      return new Promise((r) => (release = () => r(answer)));
    }
  } as unknown as Api);
  const opened = s.open();
  await vi.waitFor(() => expect(reads).toBe(1));
  s.refreshQuotes();
  s.refreshQuotes();
  release();
  await vi.waitFor(() => expect(reads).toBe(2));
  release();
  await opened;
  expect([reads, s.quote(item)?.last, s.quoteError]).toEqual([2, '1', '']);

  up = false;
  const failed = s.refreshQuotes();
  release();
  await failed;
  expect([s.quote(item)?.last, s.quotesAsOf, s.quoteError, s.quoting]).toEqual(['1', 'then', 'down', false]);
});

it('arranges by change with unknown ones last, either way', () => {
  const items = ['A', 'B', 'C', 'D'].map((code) => ({ market: 'US', code, name: code })) as WatchItem[];
  const rates: Record<string, string | null> = { A: '-1.5', B: null, C: '10.2', D: '9.8' };
  const codes = (o: Order) => arrange(items, o, (w) => ({ changeRatePct: rates[w.code] }) as Quote).map((w) => w.code).join('');
  expect([codes('mine'), codes('up'), codes('down')]).toEqual(['ABCD', 'CDAB', 'ADCB']);
});

it('groups items, moves them between groups, and puts a deleted group or item back', async () => {
  type Body = { groups: string[]; items: WatchItem[] };
  let kept: Body = { groups: ['x', 'y'], items: ['A', 'B', 'C'].map((code) => ({ market: 'US', code, name: code, addedAt: '', group: code === 'A' ? '' : 'x' })) };
  let up = true;
  const answer = () => (up ? { data: structuredClone(kept), response: new Response() } : { error: { detail: 'stale' }, response: new Response(null, { status: 409 }) });
  const one = (i: { params: { path: { code: string } } }) => i.params.path.code;
  const s = new WatchlistStore({
    GET: async () => answer(),
    PUT: async (path: string, i: { body: Body; params: { path: { code: string } } }) => {
      if (path.endsWith('{code}')) kept.items.push({ market: 'US', code: one(i), name: one(i), addedAt: '', group: '' });
      else if (up) kept = { groups: i.body.groups, items: i.body.items.map((w) => ({ ...w, name: w.code, addedAt: '' })) };
      return answer();
    },
    DELETE: async (_: string, i: { params: { path: { code: string } } }) => {
      kept.items = kept.items.filter((w) => w.code !== one(i));
      return answer();
    },
    POST: async () => ({ data: { quotes: [], asOf: '' }, response: new Response() })
  } as unknown as Api);
  const now = () => sections(s.items!, s.groups).map((g) => `${g.name}:${g.items.map((w) => w.code).join('')}`).join(' ');
  const item = (code: string) => s.items!.find((w) => w.code === code)!;
  await s.read();
  expect(now()).toBe(':A x:BC y:');
  await s.place(item('A'), 'x', 1);
  expect(now()).toBe(': x:BAC y:');
  await s.remove(item('A'));
  await s.undo();
  expect(now()).toBe(': x:BAC y:');
  await s.moveGroup('y', 0);
  await s.renameGroup('x', 'z');
  expect(now()).toBe(': y: z:BAC');
  await s.dropGroup('z');
  expect(now()).toBe(':BAC y:');
  await s.place(item('A'), 'y', 0); // sorted elsewhere since: it stays there
  await s.undoGroup();
  expect([now(), s.dropped]).toEqual([': y:A z:BC', null]);
  up = false;
  await s.place(item('A'), '', 0);
  expect([now(), s.error]).toEqual([': y:A z:BC', 'stale']);
});
