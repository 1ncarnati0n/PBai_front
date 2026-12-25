import type { Api, Quote, Recent, SearchResult, WatchItem } from '#lib/api/client.ts';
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

/** One group and what is in it. The first section, named '', holds the items in no group. */
export type Section = { name: string; items: WatchItem[] };

export function sections(items: WatchItem[], groups: string[]): Section[] {
  return ['', ...groups].map((name) => ({
    name,
    items: items.filter((w) => (groups.includes(w.group) ? w.group : '') === name)
  }));
}

const RECENT_AGE = 3_600_000; // the server keeps them as long
const RECENT_RETRY = 300_000;
const keyOf = (s: Key) => `${s.market}:${s.code}`;

export class WatchlistStore {
  items = $state.raw<WatchItem[] | null>(null);
  groups = $state.raw<string[]>([]);
  error = $state('');
  busy = $state(false);
  /** The item just removed, offered for undo. */
  removed = $state.raw<WatchItem | null>(null);

  #removedFrom = 0;
  /** The group just deleted, offered for undo, with what was in it. */
  dropped = $state.raw<{ name: string; at: number; items: WatchItem[] } | null>(null);

  /** Prices of the last good read, kept when a later read fails. */
  quotes = $state.raw<Quote[]>([]);
  quotesAsOf = $state('');
  quoteError = $state('');
  quoting = $state(false);
  #quoteAgain = false;

  /** Closes of the last months by security; null when they could not be read. */
  recents = $state.raw<Record<string, { at: number; view: Recent | null }>>({});
  #reading = false;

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

  recent = (s: Key) => this.recents[keyOf(s)];

  /** Reads the missing and old ones, one at a time: the provider limits calls. */
  async readRecents() {
    if (this.#reading) return;
    this.#reading = true;
    const due = (w: WatchItem) => {
      const r = this.recent(w);
      return !r || Date.now() - r.at >= (r.view ? RECENT_AGE : RECENT_RETRY);
    };
    for (let w; (w = this.items?.find(due)); ) {
      const { market, code } = w;
      let view: Recent | null = null;
      try {
        view = (await this.#api.POST('/api/v1/charts/{market}/{code}/recent', { params: { path: { market, code } } })).data ?? null;
      } catch {
        // shown as missing, and tried again later
      }
      this.recents = { ...this.recents, [keyOf(w)]: { at: Date.now(), view } };
    }
    this.#reading = false;
  }

  /** Reads the list alone, without prices. */
  read = () => this.#run(() => this.#api.GET('/api/v1/watchlist'));

  async open() {
    if (!this.items && !(await this.read())) return;
    void this.readRecents();
    await this.refreshQuotes();
  }

  async add({ market, code }: Key) {
    const done = await this.#run(() => this.#api.PUT('/api/v1/watchlist/{market}/{code}', { params: { path: { market, code } } }));
    if (done && sameSecurity(this.removed, { market, code })) this.removed = null;
    if (done) {
      void this.refreshQuotes();
      void this.readRecents();
    }
  }

  async remove(item: WatchItem) {
    const { market, code } = item;
    const at = this.#section(item.group).findIndex((i) => sameSecurity(i, item));
    const done = await this.#run(() => this.#api.DELETE('/api/v1/watchlist/{market}/{code}', { params: { path: { market, code } } }));
    if (done) [this.removed, this.#removedFrom, this.dropped] = [item, at, null];
  }

  /** Puts the item just removed back where it was. */
  async undo() {
    const item = this.removed;
    if (!item) return;
    await this.add(item);
    if (!this.removed) await this.place(item, item.group, this.#removedFrom);
  }

  #section = (group: string) => sections(this.items ?? [], this.groups).find((g) => g.name === group)?.items ?? [];

  /** Puts an item at a place among a group's items, in the user's own order. */
  async place(item: Key, group: string, to: number) {
    while (this.busy) await this.#running; // a move while another is being stored waits for it
    const all = sections(this.items ?? [], this.groups);
    const found = this.items?.find((i) => sameSecurity(i, item));
    if (!found) return;
    const target = all.find((g) => g.name === group) ?? all[0]!; // its group may be gone by now
    const at = target.items.indexOf(found);
    if (at >= 0 && at === Math.min(to, target.items.length - 1)) return;
    for (const g of all) g.items = g.items.filter((i) => i !== found);
    target.items.splice(to, 0, { ...found, group: target.name });
    await this.#arrange(this.groups, all.flatMap((g) => g.items));
  }

  addGroup = (name: string) => this.#arrange([...this.groups, name], this.items ?? []);

  renameGroup = (from: string, to: string) =>
    this.#arrange(
      this.groups.map((g) => (g === from ? to : g)),
      (this.items ?? []).map((w) => (w.group === from ? { ...w, group: to } : w))
    );

  moveGroup(name: string, to: number) {
    if (to < 0 || to >= this.groups.length) return;
    return this.#arrange(this.groups.filter((g) => g !== name).toSpliced(to, 0, name), this.items ?? []);
  }

  /** Deletes a group; its items stay on the list, in no group. */
  async dropGroup(name: string) {
    const gone = { name, at: this.groups.indexOf(name), items: this.#section(name) };
    const items = (this.items ?? []).map((w) => (w.group === name ? { ...w, group: '' } : w));
    if (await this.#arrange(this.groups.filter((g) => g !== name), items)) [this.dropped, this.removed] = [gone, null];
  }

  /** Brings the deleted group back with those of its items still on the list and in no group. */
  async undoGroup() {
    const gone = this.dropped;
    if (!gone) return;
    const all = this.items ?? [];
    const back = gone.items.filter((w) => all.some((i) => sameSecurity(i, w) && !i.group));
    const rest = all.filter((i) => !back.some((w) => sameSecurity(i, w)));
    if (await this.#arrange(this.groups.toSpliced(gone.at, 0, gone.name), [...rest, ...back])) this.dropped = null;
  }

  /** Shows the new groups and order at once, then stores them; a refusal puts the old ones back. */
  async #arrange(groups: string[], items: WatchItem[]) {
    if (this.busy) return false;
    const before = [this.groups, this.items] as const;
    [this.groups, this.items] = [groups, items];
    const body = { groups, items: items.map(({ market, code, group }) => ({ market, code, group })) };
    const done = await this.#run(() => this.#api.PUT('/api/v1/watchlist', { body }));
    if (!done) [this.groups, this.items] = before;
    return done;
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

  #running?: Promise<boolean>;
  // Every answer is the whole list as stored.
  #run(request: () => Promise<{ data?: { groups: string[]; items: WatchItem[] }; error?: { detail?: string; title?: string }; response: Response }>): Promise<boolean> {
    return this.busy ? Promise.resolve(false) : (this.#running = this.#send(request));
  }

  async #send(request: () => Promise<{ data?: { groups: string[]; items: WatchItem[] }; error?: { detail?: string; title?: string }; response: Response }>) {
    this.busy = true;
    this.error = '';
    try {
      const { data, error, response } = await request();
      if (data) [this.groups, this.items] = [data.groups, data.items];
      else this.error = problemText(error, response);
    } catch {
      this.error = OFFLINE;
    } finally {
      this.busy = false;
    }
    return !this.error;
  }
}
