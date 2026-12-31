import { expect, it } from 'vitest';
import type { Api } from '#lib/api/client.ts';
import { choiceFrom, CompareStore, MAX, startOf, withColor } from './store.svelte.ts';

const voo = { market: 'US' as const, code: 'VOO', name: 'VOO' };

it('reads a saved choice and drops what it cannot use', () => {
  const items = [{ ...voo, color: 3 }, { ...voo, color: 1 }, null, { market: 'JP', code: '1' }, { market: 'KR', code: 'A', color: 3 }];
  expect(choiceFrom({ items, span: 'custom', from: '2026-01-02', to: 'x' })).toEqual({
    items: [{ ...voo, color: 3 }, { market: 'KR', code: 'A', name: 'A', color: 0 }],
    span: 'custom',
    from: '2026-01-02',
    to: ''
  });
  expect(choiceFrom({ span: 'toString' })).toEqual({ items: [], span: '6m', from: '', to: '' });
});

it('gives a new line the first free colour', () => {
  expect(withColor([{ ...voo, color: 0 }, { ...voo, code: 'B', color: 2 }], { ...voo, code: 'C' }).color).toBe(1);
});

it('says which security there was no room for, until one is taken out', async () => {
  const answer = { data: {}, response: new Response() };
  const store = new CompareStore({ GET: async () => answer, POST: async () => answer } as unknown as Api);
  for (let i = 0; i < MAX; i++) await store.add({ ...voo, code: 'S' + i });
  await store.add(voo);
  expect([store.choice.items.length, store.left]).toEqual([MAX, 'VOO']);
  await store.remove({ ...voo, code: 'S0' });
  expect(store.left).toBe('');
});

it('counts months back to a real date', () => {
  expect(startOf('6m', new Date(2026, 7, 31))).toBe('2026-02-28');
  expect(startOf('1y', new Date(2026, 11, 24))).toBe('2025-12-24');
  expect(startOf('all', new Date())).toBe('');
});
