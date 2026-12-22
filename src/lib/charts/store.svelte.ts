import type { Api, Chart } from '#lib/api/client.ts';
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

/** The security on the chart and its newest stored daily bars. */
export class ChartStore {
  security = $state.raw<Security | null>(null);
  data = $state.raw<Chart | null>(null);
  error = $state('');
  busy = $state(false);
  #api: Api;
  #latest = 0;

  constructor(api: Api) {
    this.#api = api;
  }

  /** Shows a security: stored bars when there are any, else a first download. */
  async select(s: Security) {
    const same = s.market === this.security?.market && s.code === this.security.code;
    if (same && (this.data || this.busy)) return;
    this.security = s;
    this.data = null; // never show the previous security's bars under a new name
    await this.#run(async () => {
      const stored = await this.#api.GET('/api/v1/charts/{market}/{code}/latest', this.#path(s));
      return stored.response.status === 404 ? this.#download(s) : stored;
    });
  }

  /** Downloads the bars again. The current chart stays until the new one is here. */
  async refresh() {
    const s = this.security;
    if (s && !this.busy) await this.#run(() => this.#download(s));
  }

  #path = ({ market, code }: Security) => ({ params: { path: { market, code } } });
  #download = (s: Security) => this.#api.POST('/api/v1/charts/{market}/{code}/bar-sets', this.#path(s));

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
    this.busy = false;
  }
}
