import { describe as group, expect, it } from 'vitest';
import type { BacktestSpec } from '#lib/api/client.ts';
import { describe, toDraft, toSpec } from './draft.ts';

const spec: BacktestSpec = {
  weights: [{ asset: 'us_stock', pct: '60' }, { asset: 'us_bond', pct: '40' }],
  rebalance: 'yearly', trendMonths: 0, from: '', to: '', currency: 'KRW', startKrw: '100000000',
  costPct: '0.1', gainsTaxPct: '22', deductionKrw: '2500000', incomeTaxPct: '15.4', dividendYieldPct: '1.5'
};

group('backtest draft', () => {
  it('goes to the backend as it came, with every asset named', () => {
    const d = toDraft(spec);
    expect(d.startKrw).toBe('100,000,000');
    expect(toSpec(d)).toEqual({ ...spec, weights: [{ asset: 'us_stock', pct: '60' }, { asset: 'exus_stock', pct: '0' }, { asset: 'us_bond', pct: '40' }, { asset: 'us_bill', pct: '0' }] });
  });
  it('sends the trend only when it is on', () => {
    expect(toSpec({ ...toDraft(spec), trendMonths: 'x' })?.trendMonths).toBe(0);
    expect(toSpec({ ...toDraft(spec), trend: true })?.trendMonths).toBe(10);
    expect(toSpec({ ...toDraft(spec), trend: true, trendMonths: '1' })).toBeNull();
  });
  it('refuses what cannot be read', () => {
    for (const bad of [{ from: '2007-13' }, { startKrw: '' }, { costPct: '6' }, { gainsTaxPct: '' }, { deductionKrw: '많이' }]) expect(toSpec({ ...toDraft(spec), ...bad })).toBeNull();
  });
  it('tells attempts apart in one line', () => {
    expect(describe({ ...spec, trendMonths: 10, currency: 'USD' })).toBe('미국 주식 60% + 10년 국채 40% · 해마다 되돌림 · 10개월 추세 · 달러 기준');
  });
});
