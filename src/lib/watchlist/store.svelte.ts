import type { Api, Quote, SearchResult, WatchItem } from '#lib/api/client.ts';
import { OFFLINE, problemText } from '#lib/portfolio/store.svelte.ts';

type Key = Pick<WatchItem, 'market' | 'code'>;
export const sameSecurity = (a: Key | null | undefined, b: Key | null | undefined) =>
  !!a && !!b && a.market === b.market && a.code === b.code;

/**
 * A query worth sending. While Korean is being typed the last syllable is often
 * a lone consonant ("삼ㅅ"), which no name contains, so it is left off.
 */
export const usableQuery = (typed: string) => typed.replace(/[\u3131-\u318e]+$/, '').trim();

export type Order = 'mine' | 'name' | 'up' | 'down';

/** The items in the order to show. Numbers only decide the order; an unknown change goes last. */
export function arrange(items: WatchItem[], order: Order, quote: (w: WatchItem) => Quote | undefined): WatchItem[] {
  if (order === 'mine') return items;
  if (order === 'name') return items.toSorted((a, b) => a.name.localeCompare(b.name, 'ko'));
  const rate = (w: WatchItem) => {
    const v = quote(w)?.changeRatePct;
    return v == null ? null : +v;
  };
  return items.toSorted((a, b) => {
    const [x, y] = [rate(a), rate(b)];
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return order === 'up' ? y - x : x - y;
  });
}

export class WatchlistStore {
  items = $state.raw<WatchItem[] | null>(null);
  error = $state('');
  busy = $state(false);
  /** The item just removed, offered for undo. */
  removed = $state.raw<WatchItem | null>(null);

  #removedFrom = 0;

  /** Prices of the last good read, kept when a later read fails. */
  quotes = $state.raw<Quote[]>([]);
  quotesAsOf = $state('');
  quoteError = $state('');
  quoting = $state(false);
  #quoteAgain = false;

  result = $state.raw<SearchResult | null>(null);
  searchError = $state('');
  searching = $state(false);
  #api: Api;
  #latest = 0;

  constructor(api: Api) {
    this.#api = api;
  }

  has = (s: Key) => !!this.items?.some((i) => sameSecurity(i, s));

  quote = (s: Key) => this.quotes.find((q) => sameSecurity(q, s));

  /** Reads current prices. A call during a read makes it read once more, so an item added meanwhile gets its price. */
  async refreshQuotes() {
    if (this.quoting) {
      this.#quoteAgain = true;
      return;
    }
    if (!this.items?.length) return;
    this.quoting = true;
    try {
      const { data, error, response } = await this.#api.POST('/api/v1/watchlist/quotes');
      if (data) [this.quotes, this.quotesAsOf] = [data.quotes, data.asOf];
      this.quoteError = data ? '' : problemText(error, response);
    } catch {
      this.quoteError = OFFLINE;
    }
    this.quoting = false;
    if (this.#quoteAgain) {
      this.#quoteAgain = false;
      await this.refreshQuotes();
    }
  }

  /** Reads the list alone, without prices. */
  read = () => this.#run(() => this.#api.GET('/api/v1/watchlist'));

  async open() {
    if (!this.items && !(await this.read())) return;
    await this.refreshQuotes();
  }

  async add({ market, code }: Key) {
    const done = await this.#run(() => this.#api.PUT('/api/v1/watchlist/{market}/{code}', { params: { path: { market, code } } }));
    if (done && sameSecurity(this.removed, { market, code })) this.removed = null;
    if (done) void this.refreshQuotes();
  }

  async remove(item: WatchItem) {
    const { market, code } = item;
    const at = this.items?.findIndex((i) => sameSecurity(i, item)) ?? 0;
    const done = await this.#run(() => this.#api.DELETE('/api/v1/watchlist/{market}/{code}', { params: { path: { market, code } } }));
    if (done) [this.removed, this.#removedFrom] = [item, at];
  }

  /** Puts the item just removed back where it was. */
  async undo() {
    const item = this.removed;
    if (!item) return;
    await this.add(item);
    if (!this.removed) await this.move(item, this.#removedFrom);
  }

  /** Moves an item to a place in the user's own order, at once here and then on the server. */
  async move(item: Key, to: number) {
    const before = this.items;
    const from = before?.findIndex((i) => sameSecurity(i, item)) ?? -1;
    if (!before || this.busy || from < 0 || to < 0 || to >= before.length || to === from) return;
    const items = before.toSpliced(from, 1).toSpliced(to, 0, before[from]!);
    this.items = items;
    const body = { items: items.map(({ market, code }) => ({ market, code })) };
    if (!(await this.#run(() => this.#api.PUT('/api/v1/watchlist', { body })))) this.items = before;
  }

  /** Searches; only the newest query's answer is kept. An empty query clears. */
  async search(typed: string) {
    const id = ++this.#latest;
    const q = usableQuery(typed);
    this.searchError = '';
    if (!q) {
      this.result = null;
      this.searching = false;
      return;
    }
    this.searching = true;
    let result: SearchResult | null = null;
    let failed = '';
    try {
      const { data, error, response } = await this.#api.GET('/api/v1/securities', { params: { query: { q } } });
      if (data) result = data;
      else failed = problemText(error, response);
    } catch {
      failed = OFFLINE;
    }
    if (id !== this.#latest) return;
    this.result = result;
    this.searchError = failed;
    this.searching = false;
  }

  // Every answer is the whole list as stored.
  async #run(request: () => Promise<{ data?: { items: WatchItem[] }; error?: { detail?: string; title?: string }; response: Response }>) {
    if (this.busy) return false;
    this.busy = true;
    this.error = '';
    try {
      const { data, error, response } = await request();
      if (data) this.items = data.items;
      else this.error = problemText(error, response);
    } catch {
      this.error = OFFLINE;
    } finally {
      this.busy = false;
    }
    return !this.error;
  }
}
