import type { Api, Comparison } from '#lib/api/client.ts';
import { securityFrom, type Security } from '#lib/charts/store.svelte.ts';
import { OFFLINE, problemText } from '#lib/portfolio/store.svelte.ts';
import { sameSecurity } from '#lib/watchlist/store.svelte.ts';

export const MAX = 5;
/** Months back from today; `all` is from the first shared day, `custom` the user's own dates. */
export const SPANS = { '3m': 3, '6m': 6, '1y': 12, all: 0, custom: 0 } as const;
export type Span = keyof typeof SPANS;
/** The colour stays with the security, whichever others come and go. */
export type Picked = Security & { color: number };
export type Choice = { items: Picked[]; span: Span; from: string; to: string };

const EMPTY: Choice = { items: [], span: '6m', from: '', to: '' };
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? v : '');

/** Reads the choice back from a saved layout, dropping what it cannot use. */
export function choiceFrom(params: Record<string, unknown> | undefined): Choice {
  const { items, span, from, to } = params ?? {};
  const kept: Picked[] = [];
  for (const raw of Array.isArray(items) ? items : []) {
    const s = securityFrom(raw ?? {});
    if (s && kept.length < MAX && !kept.some((k) => sameSecurity(k, s))) kept.push(withColor(kept, s, raw.color));
  }
  return { items: kept, span: typeof span === 'string' && Object.hasOwn(SPANS, span) ? (span as Span) : EMPTY.span, from: day(from), to: day(to) };
}

export function withColor(items: Picked[], { market, code, name }: Security, wish?: unknown): Picked {
  const free = Array.from({ length: MAX }, (_, i) => i).filter((c) => !items.some((i) => i.color === c));
  return { market, code, name, color: free.find((c) => c === wish) ?? free[0] ?? 0 };
}

/** The first date to ask for: a calendar date some months back, the month's last day when it is shorter. */
export function startOf(span: Span, today: Date): string {
  if (!SPANS[span]) return '';
  const d = new Date(Date.UTC(today.getFullYear(), today.getMonth() - SPANS[span] + 1, 0));
  d.setUTCDate(Math.min(today.getDate(), d.getUTCDate()));
  return d.toISOString().slice(0, 10);
}

/** Up to five securities measured over the same days. */
export class CompareStore {
  choice = $state.raw<Choice>(EMPTY);
  data = $state.raw<Comparison | null>(null);
  error = $state('');
  busy = $state(false);
  /** The one there was no room for. */
  left = $state('');
  /** Told when the user changes the choice, to save it. */
  onchange: (() => void) | undefined;
  #api: Api;
  #latest = 0;

  constructor(api: Api) {
    this.#api = api;
  }

  has = (s: Security) => this.choice.items.some((i) => sameSecurity(i, s));

  add(s: Security) {
    const { items } = this.choice;
    if (this.has(s)) return;
    if (items.length === MAX) this.left = s.name;
    else this.set({ items: [...items, withColor(items, s)] });
  }
  remove(s: Security) {
    this.set({ items: this.choice.items.filter((i) => !sameSecurity(i, s)) });
  }
  set(change: Partial<Choice>) {
    this.choice = { ...this.choice, ...change };
    this.onchange?.();
    return this.load();
  }

  /** Compares stored bars. Ones never downloaded are downloaded first; `fresh` downloads them all again. */
  async load(fresh = false) {
    const id = ++this.#latest;
    const { items, span, from, to } = this.choice;
    this.left = '';
    this.error = span === 'custom' && from && to && from > to ? '끝일이 시작일보다 빠릅니다.' : '';
    if (!items.length || this.error) {
      this.data = null;
      this.busy = false;
      return;
    }
    this.busy = true;
    const query = {
      security: items.map((i) => `${i.market}:${i.code}`),
      from: (span === 'custom' ? from : startOf(span, new Date())) || undefined,
      to: (span === 'custom' && to) || undefined
    };
    let data: Comparison | undefined;
    let failed = '';
    try {
      if (fresh) failed = await this.#download(items);
      const ask = () => this.#api.GET('/api/v1/compare', { params: { query } });
      let answer = failed ? undefined : await ask();
      const missing = answer?.data?.missing;
      if (missing?.length && id === this.#latest) {
        failed = await this.#download(items.filter((i) => missing.some((m) => sameSecurity(m, i))));
        if (!failed) answer = await ask();
      }
      if (!failed && answer) {
        data = answer.data;
        if (!data) failed = problemText(answer.error, answer.response);
      }
    } catch {
      failed = OFFLINE;
    }
    if (id !== this.#latest) return; // the choice changed meanwhile
    // A failed refresh keeps the numbers on screen; they still belong to this choice.
    if (data || !fresh) this.data = data ?? null;
    this.error = failed;
    this.busy = false;
  }

  async #download(items: Security[]) {
    const failures = await Promise.all(
      items.map(async ({ market, code, name }) => {
        const { error, response } = await this.#api.POST('/api/v1/charts/{market}/{code}/bar-sets', { params: { path: { market, code }, query: { limit: 1 } } });
        return response.ok ? '' : `${name}: ${problemText(error, response)}`;
      })
    );
    return failures.filter(Boolean).join(' · ');
  }
}
