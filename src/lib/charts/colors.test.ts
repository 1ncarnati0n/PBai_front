import { expect, it } from 'vitest';
import { COLORS, textOn } from './colors.ts';

// WCAG 2 contrast, worked out from the colours that are drawn.
const light = (hex: string) =>
  [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

it('writes on the axis in ink that can be read', () => {
  for (const c of Object.values(COLORS)) {
    for (const line of c.lines) expect(contrast(line, textOn(line)), line).toBeGreaterThanOrEqual(4.5);
    for (const label of [c.upLabel, c.downLabel]) expect(contrast(label, '#ffffff'), label).toBeGreaterThanOrEqual(4.5);
  }
});
