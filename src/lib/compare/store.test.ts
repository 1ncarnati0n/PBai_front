import { expect, it } from 'vitest';
import { choiceFrom, startOf, withColor } from './store.svelte.ts';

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

it('counts months back to a real date', () => {
  expect(startOf('6m', new Date(2026, 7, 31))).toBe('2026-02-28');
  expect(startOf('1y', new Date(2026, 11, 24))).toBe('2025-12-24');
  expect(startOf('all', new Date())).toBe('');
});
