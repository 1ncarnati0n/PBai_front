import { expect, it } from 'vitest';
import { distance, placeOf } from './lines.ts';

const bars = ['2026-01-05', '2026-01-12', '2026-01-19'].map((date) => ({ date }));

it('places a date in the bar that holds it', () => {
  expect(placeOf(bars, '2026-01-12', 'week')).toBe(1);
  expect(placeOf(bars, '2026-01-15', 'week')).toBe(1); // drawn on a daily chart
  expect(placeOf(bars, '2026-02-15', 'week')).toBe(2);
  expect(placeOf(bars, '2025-12-22', 'week')).toBe(-2); // before the stored bars
  expect(placeOf([{ date: '2026-01-05' }], '2025-12-29', 'day')).toBe(-5);
});

it('measures to a line that goes on to the right, not to the left', () => {
  expect(distance([20, 3], [0, 0], [10, 0])).toBe(3);
  expect(distance([-4, 3], [0, 0], [10, 0])).toBe(5);
});
