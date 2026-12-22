import { describe, expect, it } from 'vitest';
import type { Assigned, Portfolio } from '#lib/api/client.ts';
import { assume, carry, type Holding } from './classification.ts';

const etf = { market: 'KR', code: '360750', assetClass: 'kr_listed_global_etf', fxExposure: 'krw_unhedged_global' } as Holding;
const HEDGED = 'kr_listed_global_etf/krw_hedged_global';
const hedged: Assigned = { market: 'KR', code: '360750', assetClass: 'kr_listed_global_etf', fxExposure: 'krw_hedged_global' };
const recorded = (...holdings: Holding[]) => ({ holdings }) as unknown as Portfolio;

describe('assume', () => {
  it('replaces the earlier assumption of the same security', () => {
    const first = assume([], etf, 'kr_equity/krw_pure');
    expect(assume(first, etf, HEDGED)).toEqual([hedged]);
  });
  it('drops the assumption when the recorded class is picked again', () => {
    expect(assume([hedged], etf, 'kr_listed_global_etf/krw_unhedged_global')).toEqual([]);
  });
  it('never sends a class of the other market', () => {
    expect(assume([], etf, 'us_etf/usd_direct')).toEqual([]);
  });
});

describe('carry', () => {
  it('drops securities no longer held', () => {
    expect(carry([hedged], recorded())).toEqual([]);
  });
  it('drops an assumption the record now agrees with', () => {
    expect(carry([hedged], recorded({ ...etf, fxExposure: 'krw_hedged_global' }))).toEqual([]);
  });
  it('matches codes whatever their case', () => {
    const mixed = { ...etf, code: '0101n0' };
    const pending = [{ ...hedged, code: '0101N0' }];
    expect(carry(pending, recorded(mixed))).toEqual(pending);
  });
});
