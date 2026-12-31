import type { Portfolio, Targets, TargetsView } from '#lib/api/client.ts';
import { percentError } from '#lib/principles/draft.ts';

// The target form's side: each share is the text in its field, '' for "no target".
export type Row = { id: string; pct: string };
/** The form as it is being filled in. `version` is what it was started from: saving over anything newer is refused. */
export type TargetDraft = { version: number; rows: Row[]; band: string; typed?: boolean };

/** Empty rows for what is held and has none. */
export const missing = (rows: Row[], data: Portfolio): Row[] =>
  [...data.underlyings.groups.map((g) => g.id), 'cash'].filter((id) => !rows.some((r) => r.id === id)).map((id) => ({ id, pct: '' }));

/** The saved targets, then what is held without one. */
export function toTargetDraft(view: TargetsView, data: Portfolio): TargetDraft {
  const rows = (view.targets?.lines ?? []).map((l) => ({ id: l.id, pct: l.pct }));
  return { version: view.version, rows: [...rows, ...missing(rows, data)], band: view.targets?.bandPct ?? '5' };
}

/** Typed percent in hundredths, so that 33.33 + 33.33 + 33.34 adds up exactly. null when it cannot be read. */
export function hundredths(v: string): number | null {
  if (percentError(v, 0)) return null;
  const [whole, part = ''] = v.split('.');
  return Number(whole) * 100 + Number(part.padEnd(2, '0'));
}

/** How far the typed shares are from 100%, in hundredths; null while one cannot be read. */
export function left(rows: Row[]): number | null {
  let sum = 0;
  for (const r of rows) {
    if (!r.pct.trim()) continue;
    const v = hundredths(r.pct.trim());
    if (v === null) return null;
    sum += v;
  }
  return 10000 - sum;
}

/** 1050 → 10.5 */
export const asPercent = (h: number) => String(h / 100);

export const bandError = (v: string) => (percentError(v, 0) || !hundredths(v) || hundredths(v)! > 5000 ? '0보다 크고 50 이하인 숫자를 넣으세요.' : '');

/** The form as the backend takes it, or null while it is not ready to save. */
export function toTargets(rows: Row[], band: string): Targets | null {
  if (bandError(band.trim()) || left(rows) !== 0) return null;
  return { bandPct: band.trim(), lines: rows.filter((r) => r.pct.trim()).map((r) => ({ id: r.id, pct: r.pct.trim() })) };
}
