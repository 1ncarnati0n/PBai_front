import type { Api, Chart, Indicator } from '#lib/api/client.ts';
import { DEFAULTS, query, type Settings } from './studies.ts';
import { OFFLINE, problemText } from '#lib/portfolio/store.svelte.ts';

export type Security = { market: Chart['market']; code: string; name: string };

type Problem = { detail?: string; title?: string };
type Answer = { data?: Chart; error?: Problem; response: Response };

/** Reads a security back from a saved layout, which may be old or hand-edited. */
export function securityFrom(params: Record<string, unknown> | undefined): Security | null {
  const { market, code, name } = params ?? {};
  if ((market !== 'KR' && market !== 'US') || typeof code !== 'string' || !code) return null;
  return { market, code, name: typeof name === 'string' ? name : code };
}

/** The security on the chart, its newest stored bars, and how to show them. */
export class ChartStore {
  security = $state.raw<Security | null>(null);
  data = $state.raw<Chart | null>(null);
  error = $state('');
  busy = $state(false);
  settings = $state.raw<Settings>(DEFAULTS);
  /** Every indicator on offer; empty until read. */
  catalog = $state.raw<Indicator[]>([]);
  /** How many indicators one chart may ask for. */
  max = $state(16);
  catalogError = $state('');
  /** Told when the user changes the settings, to save them. */
  onsettings: (() => void) | undefined;
  #api: Api;
  #latest = 0;
  #downloading = false;

  constructor(api: Api) {
    this.#api = api;
  }

  async loadCatalog() {
    if (this.catalog.length) return;
    this.catalogError = '';
    try {
      const { data, error, response } = await this.#api.GET('/api/v1/indicators');
      if (data) [this.catalog, this.max] = [data.indicators, data.max];
      else this.catalogError = problemText(error, response);
    } catch {
      this.catalogError = OFFLINE;
    }
  }

  /** Changes how the chart is shown, asking the server again only when the numbers differ. */
  async set(change: Partial<Settings>) {
    const before = JSON.stringify(query(this.settings));
    this.settings = { ...this.settings, ...change };
    this.onsettings?.();
    const s = this.security;
    if (!s || before === JSON.stringify(query(this.settings))) return;
    // During a download: ask for it again, which the server joins to the running one.
    await this.#run(this.#downloading ? () => this.#download(s) : () => this.#stored(s));
  }

  /** Shows a security: stored bars when there are any, else a first download. */
  async select(s: Security) {
    const same = s.market === this.security?.market && s.code === this.security.code;
    if (same && (this.data || this.busy)) return;
    this.security = s;
    this.#downloading = false;
    this.data = null; // never show the previous security's bars under a new name
    await this.#run(() => this.#stored(s));
  }

  /** Downloads the bars again. The current chart stays until the new one is here. */
  async refresh() {
    const s = this.security;
    if (s && !this.busy) await this.#run(() => this.#download(s));
  }

  #params = ({ market, code }: Security) => ({ params: { path: { market, code }, query: query(this.settings) } });

  async #stored(s: Security) {
    const stored = await this.#api.GET('/api/v1/charts/{market}/{code}/latest', this.#params(s));
    return stored.response.status === 404 ? this.#download(s) : stored;
  }

  #download(s: Security) {
    this.#downloading = true;
    return this.#api.POST('/api/v1/charts/{market}/{code}/bar-sets', this.#params(s));
  }

  async #run(request: () => Promise<Answer>) {
    const id = ++this.#latest;
    this.busy = true;
    this.error = '';
    let data: Chart | undefined;
    let failed = '';
    try {
      const answer = await request();
      data = answer.data;
      if (!data) failed = problemText(answer.error, answer.response);
    } catch {
      failed = OFFLINE;
    }
    if (id !== this.#latest) return; // another security was chosen meanwhile
    if (data) this.data = data;
    this.error = failed;
    this.busy = this.#downloading = false;
  }
}
