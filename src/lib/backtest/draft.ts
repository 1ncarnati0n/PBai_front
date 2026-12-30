import type { BacktestSpec } from '#lib/api/client.ts';
import { digits, moneyError, percentError, tidy } from '#lib/principles/draft.ts';

// The form's side of a backtest: every number is the text in its field.
type Asset = BacktestSpec['weights'][number]['asset'];
export type AssetId = Exclude<Asset, 'kr_asset'>;

export const blankAssumptions = () => ({
  koreaYieldPct: '0', koreaIncomeTaxPct: '0', koreaSellTaxPct: '0',
  fees: { us_stock: '0', exus_stock: '0', us_bond: '0', us_bill: '0', kr_asset: '0' }
});
const PERCENTS = ['costPct', 'gainsTaxPct', 'incomeTaxPct', 'dividendYieldPct'] as const;
/** The most each may be; the backend refuses more. */
export const MOST = { costPct: 5, gainsTaxPct: 60, incomeTaxPct: 60, dividendYieldPct: 10 } as const;
export type Draft = Omit<BacktestSpec, 'weights' | 'trendMonths'> & { weights: Record<AssetId, string>; trend: boolean; trendMonths: string };

export const toDraft = (s: BacktestSpec): Draft => {
  const weights: Record<AssetId, string> = { us_stock: '0', exus_stock: '0', us_bond: '0', us_bill: '0' };
  for (const w of s.weights) if (w.asset !== 'kr_asset') weights[w.asset] = w.pct;
  const plan = s.plan && { ...s.plan, monthlyKrw: tidy(s.plan.monthlyKrw) };
  if (plan?.assumptions) plan.assumptions = { ...plan.assumptions, fees: { ...blankAssumptions().fees, ...plan.assumptions.fees } };
  return { ...s, ...(plan ? { plan } : {}), weights, trend: s.trendMonths > 0, trendMonths: String(s.trendMonths || 10), startKrw: tidy(s.startKrw), deductionKrw: tidy(s.deductionKrw) };
};

export const trendError = (d: Draft) =>
  !d.trend || (/^\d{1,2}$/.test(d.trendMonths) && +d.trendMonths >= 2 && +d.trendMonths <= 24) ? '' : '2에서 24 사이의 개월 수를 넣으세요.';
export const monthError = (v: string) => (v === '' || /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? '' : '2007-01처럼 연도와 달로 적으세요.');

/** null while something typed cannot be read. Whether weights add up is the backend's to say. */
export function toSpec(d: Draft): BacktestSpec | null {
  const { trend, weights, plan, ...rest } = d;
  const a = plan?.assumptions;
  if (a && (percentError(a.koreaYieldPct, 0, 30) || percentError(a.koreaIncomeTaxPct, 0) || percentError(a.koreaSellTaxPct, 0, 5) ||
    Object.values(a.fees).some((f) => percentError(f, 0, 5)) ||
    (!Number(plan?.koreaPct) && [+a.koreaYieldPct, +a.koreaIncomeTaxPct, +a.koreaSellTaxPct, Number(a.fees.kr_asset)].some(Boolean)))) return null;
  if (plan && (d.currency !== 'KRW' || percentError(plan.koreaPct, 0) || (+plan.koreaPct > 0 && !/^[0-9A-Z]{6}$/.test(plan.koreaCode)) ||
      percentError(plan.exchangePct, 0, 5) || percentError(plan.expensePct, 0, 5) || moneyError(plan.monthlyKrw) || +digits(plan.monthlyKrw) > 1e9)) return null;
  if (Object.values(weights).some((v) => percentError(v || '0', 0)) || PERCENTS.some((k) => percentError(d[k], 0, MOST[k]))) return null;
  if (trendError(d) || monthError(d.from) || monthError(d.to) || !digits(d.startKrw) || !digits(d.deductionKrw) || moneyError(d.startKrw) || moneyError(d.deductionKrw)) return null;
  return {
    ...rest,
    ...(plan ? { plan: { ...plan, monthlyKrw: digits(plan.monthlyKrw) || '0' } } : {}),
    weights: (Object.keys(weights) as AssetId[]).map((asset) => ({ asset, pct: weights[asset] || '0' })),
    trendMonths: trend ? +d.trendMonths : 0,
    startKrw: digits(d.startKrw),
    deductionKrw: digits(d.deductionKrw)
  };
}

export const SHORT: Record<Asset, string> = { kr_asset: '국내 종목', us_stock: '미국 주식', exus_stock: '선진국 주식', us_bond: '10년 국채', us_bill: '단기국채' };
const RESTORE = { none: '', monthly: ' · 달마다 되돌림', yearly: ' · 해마다 되돌림' } as const;
/** One line that tells attempts apart. */
export const describe = (s: BacktestSpec) =>
  [...s.weights.map((w) => `${SHORT[w.asset]} ${w.pct}%`), ...(s.plan?.koreaCode ? [`국내 ${s.plan.koreaCode} ${s.plan.koreaPct}%`] : [])].join(' + ') +
  (s.plan ? ` · 월 ${tidy(s.plan.monthlyKrw)}원 · 환전 ${s.plan.exchangePct}% · 연 보수 ${s.plan.expensePct}%` : '') + RESTORE[s.rebalance] + (s.trendMonths ? ` · ${s.trendMonths}개월 추세` : '') + (s.currency === 'USD' ? ' · 달러 기준' : '');
