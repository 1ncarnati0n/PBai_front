import type { Principles } from '#lib/api/client.ts';

// The form's side of the principles: every amount is the text in its field, ''
// for "not answered". Text goes to the backend as typed digits; nothing is computed here.

type Amounts = 'monthlyEssentialKrw' | 'nearTermGoalsKrw' | 'maxLossKrw';
type OutsideAccount = Principles['outsideAccounts'][number];
type AccountAmounts = 'totalKrw' | 'riskyKrw' | 'contributedKrw';
export type AccountDraft = Omit<OutsideAccount, AccountAmounts> & Record<AccountAmounts, string>;
export type Draft = Omit<Principles, Amounts | 'outsideAccounts' | 'emergencyMonths' | 'drawdownAlertPct'> &
  Record<Amounts, string> & { emergencyMonths: string; drawdownAlertPct: string; outsideAccounts: AccountDraft[] };

const group = (v: string) => v.replace(/\B(?=(\d{3})+$)/g, ',');
const text = (v: string | null) => (v == null ? '' : group(v));

/** Typed text with commas, spaces and 원 removed. */
export const digits = (v: string) => v.replace(/[,\s원]/g, '');
/** 5000000 → 5,000,000. Anything that is not a whole number stays as typed, for the user to see. */
export function tidy(v: string): string {
  const d = digits(v);
  return /^\d+$/.test(d) ? group(d.replace(/^0+(?=\d)/, '')) : v;
}

/** 50,000,000 → 5,000만 원, so that a missing zero stands out. '' when there is nothing to add. */
export function spoken(v: string): string {
  const d = digits(v).replace(/^0+/, '');
  if (!/^\d{5,14}$/.test(d)) return '';
  const part = (n: string, unit: string) => {
    const rest = n.replace(/^0+/, '');
    return rest && group(rest) + unit;
  };
  return [part(d.slice(0, -8), '억'), part(d.slice(-8, -4), '만'), part(d.slice(-4), '')].filter(Boolean).join(' ') + ' 원';
}

export const moneyError = (v: string) => (/^\d{0,14}$/.test(digits(v)) ? '' : '0 이상의 숫자를 원 단위로 넣으세요. 예: 5,000,000');
export const percentError = (v: string, min: number, max = 100) =>
  /^\d{1,3}(\.\d{1,2})?$/.test(v) && Number(v) >= min && Number(v) <= max ? '' : `${min}에서 ${max} 사이의 숫자를 넣으세요. 소수는 둘째 자리까지 됩니다.`;
export const monthsError = (v: string) => (/^\d{1,2}$/.test(v) && Number(v) <= 60 ? '' : '0에서 60 사이의 개월 수를 넣으세요.');

export const toDraft = (p: Principles): Draft => ({
  ...p,
  emergencyMonths: String(p.emergencyMonths),
  drawdownAlertPct: p.drawdownAlertPct ?? '10', // saved before the setting existed: the backend uses 10
  monthlyEssentialKrw: text(p.monthlyEssentialKrw),
  nearTermGoalsKrw: text(p.nearTermGoalsKrw),
  maxLossKrw: text(p.maxLossKrw),
  outsideAccounts: p.outsideAccounts.map((a) => ({
    ...a, totalKrw: text(a.totalKrw), riskyKrw: text(a.riskyKrw), contributedKrw: text(a.contributedKrw)
  }))
});

const amount = (v: string) => digits(v) || null; // '' is "not answered", never 0

/** The draft as the backend takes it, or null while a field cannot be read. */
export function toPrinciples(d: Draft): Principles | null {
  const amounts = [d.monthlyEssentialKrw, d.nearTermGoalsKrw, d.maxLossKrw, ...d.outsideAccounts.flatMap((a) => [a.totalKrw, a.riskyKrw, a.contributedKrw])];
  if (amounts.some(moneyError) || monthsError(d.emergencyMonths) || percentError(d.crashPct, 10) || percentError(d.drawdownAlertPct, 3, 50) || percentError(d.satelliteMaxPct, 0)) return null;
  return {
    ...d,
    emergencyMonths: Number(d.emergencyMonths),
    monthlyEssentialKrw: amount(d.monthlyEssentialKrw),
    nearTermGoalsKrw: amount(d.nearTermGoalsKrw),
    maxLossKrw: amount(d.maxLossKrw),
    outsideAccounts: d.outsideAccounts.map((a) => ({
      ...a, totalKrw: amount(a.totalKrw), riskyKrw: amount(a.riskyKrw), contributedKrw: amount(a.contributedKrw)
    }))
  };
}

/** Today in Korea, YYYY-MM-DD: the backend judges dates by the Korean day. */
export const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
