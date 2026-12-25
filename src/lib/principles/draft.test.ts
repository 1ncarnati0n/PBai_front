import { describe, expect, it } from 'vitest';
import type { Principles } from '#lib/api/client.ts';
import { moneyError, monthsError, percentError, spoken, tidy, toDraft, toPrinciples } from './draft';

const saved: Principles = {
  monthlyEssentialKrw: '5000000', emergencyMonths: 3, nearTermGoalsKrw: '0', maxLossKrw: null, crashPct: '50', drawdownAlertPct: '12.5',
  confirmCapRaises: true, satelliteMaxPct: '0', strategyAutomation: 'paper', strategyIntervalMonths: 12,
  outsideAccounts: [{ kind: 'isa', held: 'yes', totalKrw: '1000', riskyKrw: null, contributedKrw: '0', asOf: '2026-12-24', neededBefore55: 'unknown' }]
};

describe('principles draft', () => {
  it('comes back as it was, with empty kept apart from zero', () => {
    const d = toDraft(saved);
    expect([d.monthlyEssentialKrw, d.nearTermGoalsKrw, d.maxLossKrw]).toEqual(['5,000,000', '0', '']);
    expect(toPrinciples(d)).toEqual(saved);
  });
  it('is not sent while a field cannot be read', () => {
    expect(toPrinciples({ ...toDraft(saved), maxLossKrw: '천만' })).toBeNull();
    expect(toPrinciples({ ...toDraft(saved), crashPct: '' })).toBeNull();
    expect(toPrinciples({ ...toDraft(saved), drawdownAlertPct: '51' })).toBeNull();
    expect(toDraft({ ...saved, drawdownAlertPct: undefined }).drawdownAlertPct).toBe('10');
  });
  it('checks what is typed', () => {
    expect(['', '0', '5,000,000 원'].map(moneyError)).toEqual(['', '', '']);
    expect(['-1', '1.5', '오백'].every(moneyError)).toBe(true);
    expect([percentError('50', 10), percentError('0', 0), monthsError('60')]).toEqual(['', '', '']);
    expect([percentError('9', 10), percentError('101', 0), percentError('5.123', 0), monthsError('61')].every(Boolean)).toBe(true);
  });
  it('groups digits and says large amounts in words', () => {
    expect(['5000000', '0050', '천만'].map(tidy)).toEqual(['5,000,000', '50', '천만']);
    expect(['50000000', '120005000', '100000000', '10000', '9999', '0', '', '천만'].map(spoken)).toEqual([
      '5,000만 원', '1억 2,000만 5,000 원', '1억 원', '1만 원', '', '', '', ''
    ]);
  });
});
