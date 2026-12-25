import type { Api, Chart, ChartLine, Comparison, Indicator } from '#lib/api/client.ts';
import { DEFAULTS, presetsFrom, query, type Preset, type Settings } from './studies.ts';
import { OFFLINE, problemText } from '#lib/portfolio/store.svelte.ts';

export type Security = { market: Chart['market']; code: string; name: string };

type Problem = { detail?: string; title?: string };
type Answer = { data?: Chart; error?: Problem; response: Response };

// Kept beside the dock layout, under a name of its own.
const PRESETS = 'chart-presets';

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
  /** Whether the chart fills the workspace. */
  maximized = $state(false);
  /** The user's named sets of indicators; null until read, and then nothing may be saved over them. */
  presets = $state.raw<Preset[] | null>(null);
  presetError = $state('');
  /** What the user drew on this security, in the order it was drawn. */
  lines = $state.raw<ChartLine[]>([]);
  lineError = $state('');
  /** The line just deleted, offered for undo. */
  erased = $state.raw<ChartLine | null>(null);
  /** Told when the user changes the settings, to save them. */
  onsettings: (() => void) | undefined;
  #api: Api;
  #latest = 0;
  #lineTurn = 0;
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

  /**
   * Reads or changes the lines; every answer is the whole list. A change shows
   * at once as `guess` and goes back when the server refuses it.
   */
  async #drawn(request: (path: { market: Security['market']; code: string }) => Promise<{ data?: { lines: ChartLine[] }; error?: Problem; response: Response }>, guess?: ChartLine[]) {
    const s = this.security;
    if (!s) return false;
    const turn = ++this.#lineTurn;
    const before = this.lines;
    if (guess) this.lines = guess;
    this.lineError = '';
    let failed = '';
    let lines: ChartLine[] | undefined;
    try {
      const { data, error, response } = await request({ market: s.market, code: s.code });
      lines = data?.lines;
      if (!lines) failed = problemText(error, response);
    } catch {
      failed = OFFLINE;
    }
    if (s !== this.security) return false; // another security was chosen meanwhile
    if (failed) this.lineError = failed;
    if (turn === this.#lineTurn) this.lines = lines ?? before;
    return !failed;
  }

  readLines = () => this.#drawn((path) => this.#api.GET('/api/v1/charts/{market}/{code}/lines', { params: { path } }));

  /** Draws a line, or moves the one it has the id of. */
  async saveLine({ id, kind, points }: Omit<ChartLine, 'id'> & { id?: string }) {
    const barSetId = this.data?.barSetId;
    if (!barSetId) return false;
    const body = { barSetId, kind, points };
    if (!id) return this.#drawn((path) => this.#api.POST('/api/v1/charts/{market}/{code}/lines', { params: { path }, body }), [...this.lines, { id: '', kind, points }]);
    return this.#drawn(
      ({ market, code }) => this.#api.PUT('/api/v1/charts/{market}/{code}/lines/{id}', { params: { path: { market, code, id } }, body }),
      this.lines.map((l) => (l.id === id ? { id, kind, points } : l))
    );
  }

  async removeLine(line: ChartLine) {
    const done = await this.#drawn(
      ({ market, code }) => this.#api.DELETE('/api/v1/charts/{market}/{code}/lines/{id}', { params: { path: { market, code, id: line.id } } }),
      this.lines.filter((l) => l.id !== line.id)
    );
    if (done) this.erased = line;
  }

  async restoreLine() {
    const line = this.erased;
    this.erased = null;
    if (line && !(await this.saveLine({ kind: line.kind, points: line.points }))) this.erased = line;
  }

  /** What the price did between two dates, from the stored daily bars. */
  async measure({ market, code }: Security, from: string, to: string): Promise<{ view: Comparison | null; error: string }> {
    try {
      const { data, error, response } = await this.#api.GET('/api/v1/compare', { params: { query: { security: [`${market}:${code}`], from, to } } });
      return data ? { view: data, error: '' } : { view: null, error: problemText(error, response) };
    } catch {
      return { view: null, error: OFFLINE };
    }
  }

  async loadPresets() {
    if (this.presets) return;
    this.presetError = '';
    try {
      const { data, error, response } = await this.#api.GET('/api/v1/workspaces/{id}', { params: { path: { id: PRESETS } } });
      if (data || response.status === 404) this.presets = presetsFrom(data?.layout);
      else this.presetError = problemText(error, response);
    } catch {
      this.presetError = OFFLINE;
    }
  }

  /** Stores the whole list, shown at once and put back when the server refuses. */
  async savePresets(presets: Preset[]) {
    const before = this.presets;
    if (!before) return;
    this.presets = presets;
    this.presetError = '';
    try {
      const { error, response } = await this.#api.PUT('/api/v1/workspaces/{id}', {
        params: { path: { id: PRESETS } },
        body: { schemaVersion: 1, layout: { presets } }
      });
      if (!response.ok) this.presetError = problemText(error, response);
    } catch {
      this.presetError = OFFLINE;
    }
    if (this.presetError) this.presets = before;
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
    this.lines = [];
    this.erased = null;
    this.readLines();
    await this.#run(() => this.#stored(s));
  }

  /** Downloads the bars again. The current chart stays until the new one is here. */
  async refresh() {
    const s = this.security;
    if (!s || this.busy) return;
    await this.#run(() => this.#download(s));
    if (s === this.security) await this.readLines(); // new bars can come with a split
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
