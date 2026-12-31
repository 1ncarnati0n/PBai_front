import { describe, expect, it } from 'vitest';
import { beyond, DASH, day, krw, money, pct, qty, signClass, usd, when } from './format';

describe('format', () => {
  it('groups won and rounds half to even without floats', () => {
    expect(krw('7679087.5')).toBe('7,679,088');
    expect(krw('6034276.5')).toBe('6,034,276');
    expect(krw('12345678901234567890')).toBe('12,345,678,901,234,567,890');
  });
  it('keeps unknown apart from zero', () => {
    expect(krw(null)).toBe(DASH);
    expect(pct(null)).toBe(DASH);
    expect(krw('0')).toBe('0');
  });
  it('signs profit and loss only when asked', () => {
    expect(krw('884687.5', true)).toBe('+884,688');
    expect(krw('-1200', true)).toBe('-1,200');
    expect(krw('0', true)).toBe('0');
    expect(pct('13.02', true)).toBe('+13.02%');
  });
  it('pads USD and keeps fractional shares', () => {
    expect(usd('1415.5')).toBe('1,415.50');
    expect(qty('0.125')).toBe('0.125');
  });
  it('names the unit, but not of an unknown', () => {
    expect([money('590.2', 'USD'), money('-1700', 'KRW', true), money(null, 'KRW')]).toEqual(['590.20달러', '-1,700원', DASH]);
  });

  it('writes a moment as the day and time in Korea, wherever the browser is', () => {
    expect([day('2026-12-31T15:06:31Z'), when('2026-12-31T15:06:31Z')]).toEqual(['2027-01-01', '2027-01-01 00:06']);
  });

  it('leaves out of a reason what the notices say already', () => {
    expect([beyond('현금 모름\n미결제 1건', ['현금 모름']), beyond('현금 모름', ['현금 모름']), beyond()]).toEqual(['미결제 1건', '', '']);
  });

  it('colours by sign only, and leaves zero and unknown plain', () => {
    expect(['0', '-0.00', null, ''].map(signClass)).toEqual(['', '', '', '']);
    expect(['0.01', '-0.01'].map(signClass)).toEqual(['text-up', 'text-down']);
  });
});
