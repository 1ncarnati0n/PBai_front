// Display-only formatting of the backend's decimal strings. Intl formats a
// numeric string as an exact decimal, so no value ever passes through a float.
// halfEven matches the backend's banker's rounding.

export const DASH = '—';

type Decimal = string | null | undefined;

const cache = new Map<string, Intl.NumberFormat>();
function nf(min: number, max: number, signed = false): Intl.NumberFormat {
  const key = `${min}:${max}:${signed}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat('ko-KR', {
      minimumFractionDigits: min,
      maximumFractionDigits: max,
      roundingMode: 'halfEven',
      signDisplay: signed ? 'exceptZero' : 'auto'
    });
    cache.set(key, f);
  }
  return f;
}

// null means "not known" (e.g. a missing cash balance), never zero.
function fmt(v: Decimal, min: number, max: number, signed = false): string {
  return v == null || v === '' ? DASH : nf(min, max, signed).format(v as Intl.StringNumericLiteral);
}

/** Whole won: 7679087.5 → 7,679,088 */
export const krw = (v: Decimal, signed = false) => fmt(v, 0, 0, signed);
/** Two decimals: USD amounts and FX rates. */
export const usd = (v: Decimal, signed = false) => fmt(v, 2, 2, signed);
/** A price or amount in its own currency. */
export const native = (v: Decimal, currency: 'KRW' | 'USD', signed = false) =>
  currency === 'KRW' ? krw(v, signed) : usd(v, signed);
export const UNIT = { KRW: '원', USD: '달러' } as const;
/** The same with its unit, for one that stands alone: 590.20달러 */
export const money = (v: Decimal, currency: 'KRW' | 'USD', signed = false) =>
  native(v, currency, signed) + (v == null || v === '' ? '' : UNIT[currency]);
/** Quantities can be fractional (US shares). */
export const qty = (v: Decimal) => fmt(v, 0, 6);
/** A plain number, such as an indicator without a unit. */
export const num = (v: Decimal) => fmt(v, 2, 2);
const dates = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', ...options });
  return (at: string | Date = new Date()) => f.format(new Date(at));
};
/** The day in Korea, today's when not told which, as the backend writes one: 2027-01-01 */
export const day = dates({ dateStyle: 'short' });
/** With the time: 2027-01-01 00:06 */
export const when = dates({ dateStyle: 'short', timeStyle: 'short' });
/** A reason of the backend without the lines the screen shows as notices already: they are the same, word for word. */
export const beyond = (reason = '', notices: readonly string[] = []) => reason.split('\n').filter((line) => !notices.includes(line)).join('\n');
/** 12.5 → 12.50% */
export const pct = (v: Decimal, signed = false) => (v == null || v === '' ? DASH : `${fmt(v, 2, 2, signed)}%`);

/**
 * Tailwind text colour for a profit/loss value, read from the decimal string's
 * sign (no arithmetic). Returns '' for zero or unknown. Korean convention, as
 * the candles: red up, blue down. The printed sign says the same without colour.
 */
export function signClass(v: Decimal): string {
  if (v == null || !/[1-9]/.test(v)) return '';
  return v.startsWith('-') ? 'text-down' : 'text-up';
}
