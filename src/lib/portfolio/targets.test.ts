import { describe, expect, it } from 'vitest';
import { asPercent, bandError, hundredths, left, toTargets } from './targets';

const rows = (...pcts: string[]) => pcts.map((pct, i) => ({ id: `a${i}`, pct }));

describe('target form', () => {
  it('adds typed shares exactly', () => {
    expect(left(rows('33.33', '33.33', '33.34'))).toBe(0);
    expect(left(rows('0.1', '0.2'))).toBe(9970);
    expect(left(rows('60', '', '50'))).toBe(-1000);
    expect(left(rows('60', '사십'))).toBeNull();
    expect([hundredths('5'), hundredths('5.5'), hundredths('5.05'), hundredths('5.123')]).toEqual([500, 550, 505, null]);
    expect([asPercent(9970), asPercent(1000)]).toEqual(['99.7', '10']);
  });
  it('is sent only at 100%, without the empty rows', () => {
    expect(toTargets(rows('60', '30'), '5')).toBeNull();
    expect(toTargets(rows('60', '', ' 40'), '5')).toEqual({ bandPct: '5', lines: [{ id: 'a0', pct: '60' }, { id: 'a2', pct: '40' }] });
    expect(['0', '51', '', '5.123'].every((b) => bandError(b) && !toTargets(rows('100'), b))).toBe(true);
  });
});
