import type { Assigned, Portfolio } from '#lib/api/client.ts';

export type Holding = Portfolio['holdings'][number];
type Security = Pick<Assigned, 'market' | 'code'>;
type Choice = Pick<Assigned, 'assetClass' | 'fxExposure'> & { label: string };

// The only pairs the backend accepts (domain.AssignedClassification.Check); any other is a 422.
export const CHOICES: Record<Assigned['market'], Choice[]> = {
  KR: [
    { assetClass: 'kr_equity', fxExposure: 'krw_pure', label: '국내 주식 · 원화' },
    { assetClass: 'kr_listed_global_etf', fxExposure: 'krw_unhedged_global', label: '국내 상장 해외 ETF · 환노출' },
    { assetClass: 'kr_listed_global_etf', fxExposure: 'krw_hedged_global', label: '국내 상장 해외 ETF · 환헤지' },
    { assetClass: 'kr_bond_etf', fxExposure: 'krw_pure', label: '국내 채권 ETF · 원화' },
    { assetClass: 'kr_bond_etf', fxExposure: 'krw_unhedged_global', label: '해외 채권 ETF · 환노출' },
    { assetClass: 'kr_bond_etf', fxExposure: 'krw_hedged_global', label: '해외 채권 ETF · 환헤지' }
  ],
  US: [
    { assetClass: 'us_equity', fxExposure: 'usd_direct', label: '미국 주식 · 달러' },
    { assetClass: 'us_etf', fxExposure: 'usd_direct', label: '미국 ETF · 달러' },
    { assetClass: 'us_bond_etf', fxExposure: 'usd_direct', label: '미국 상장 채권 ETF · 달러' }
  ]
};

export const choiceKey = (c: { assetClass: string; fxExposure: string }) => `${c.assetClass}/${c.fxExposure}`;

export const choiceLabel = (market: Assigned['market'], key: string) =>
  CHOICES[market].find((c) => choiceKey(c) === key)?.label ?? key;

// The backend answers with upper-case codes; a holding keeps the provider's spelling.
export const same = (a: Security, b: Security) =>
  a.market === b.market && a.code.trim().toUpperCase() === b.code.trim().toUpperCase();

/** The pending assumptions after the user picks a choice for one holding. */
export function assume(pending: Assigned[], h: Holding, key: string): Assigned[] {
  const rest = pending.filter((p) => !same(p, h));
  const c = CHOICES[h.market].find((c) => choiceKey(c) === key);
  // Picking what is already recorded is not an assumption.
  if (!c || key === choiceKey(h)) return rest;
  return [...rest, { market: h.market, code: h.code, assetClass: c.assetClass, fxExposure: c.fxExposure }];
}

/**
 * Which pending assumptions survive when the recorded portfolio changes (a new
 * snapshot, or a classification saved or removed).
 *
 * Two kinds must always go: securities no longer held (the backend answers 422)
 * and assumptions the record now agrees with.
 */
export function carry(pending: Assigned[], recorded: Portfolio): Assigned[] {
  // TODO(human): decide whether a *new snapshot* should also clear the rest.
  // Today they are kept, so a what-if continues on the refreshed prices.
  return pending.filter((p) => {
    const h = recorded.holdings.find((h) => same(h, p));
    return h !== undefined && choiceKey(h) !== choiceKey(p);
  });
}
