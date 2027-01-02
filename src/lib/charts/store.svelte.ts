import type { Api, Chart, ChartLine, Comparison, Indicator } from '#lib/api/client.ts';
import { DEFAULTS, SPANS, VOLUME, presetsFrom, query, type Preset, type Settings } from './studies.ts';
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
  /** A line as it was before it was last moved or deleted, offered for undo. */
  before = $state.raw<ChartLine | null>(null);
  /** Told when the user changes the settings, to save them. */
  onsettings: (() => void) | undefined;
  #api: Api;
  get api() { return this.#api; }
  #latest = 0;
  #lineTurn = 0;
  #downloading = $state(0);
  #exhausted = $state(false);
  width = 800;
  paging = $state(false);
  get initialLimit() {
    // The default span plus a short runway for panning and forward-shifted studies.
    const visible = SPANS[this.settings.interval][1]![1];
    return visible + Math.max(32, Math.ceil(this.width / 16));
  }
  canExtend = $derived(!!this.data?.canExtend && !this.#exhausted);
  extending = $derived(this.paging || (!!this.data && this.#downloading > this.data.depth));

  constructor(api: Api) {
    this.#api = api;
  }

  async loadCatalog() {
    if (this.catalog.length) return;
    this.catalogError = '';
    try {
      const { data, error, response } = await this.#api.GET('/api/v1/indicators');
      if (data) [this.catalog, this.max] = [[VOLUME, ...data.indicators], data.max];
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

  /** Draws a line, or moves the one it has the id of. An undo is not itself offered for undo. */
  async saveLine({ id, kind, points }: Omit<ChartLine, 'id'> & { id?: string }, undo = false) {
    const barSetId = this.data?.barSetId;
    if (!barSetId) return false;
    const body = { barSetId, kind, points };
    if (!id) return this.#drawn((path) => this.#api.POST('/api/v1/charts/{market}/{code}/lines', { params: { path }, body }), [...this.lines, { id: '', kind, points }]);
    const before = this.lines.find((l) => l.id === id) ?? null;
    const done = await this.#drawn(
      ({ market, code }) => this.#api.PUT('/api/v1/charts/{market}/{code}/lines/{id}', { params: { path: { market, code, id } }, body }),
      this.lines.map((l) => (l.id === id ? { id, kind, points } : l))
    );
    if (done && !undo) this.before = before;
    return done;
  }

  async removeLine(line: ChartLine) {
    const done = await this.#drawn(
      ({ market, code }) => this.#api.DELETE('/api/v1/charts/{market}/{code}/lines/{id}', { params: { path: { market, code, id: line.id } } }),
      this.lines.filter((l) => l.id !== line.id)
    );
    if (done) this.before = line;
  }

  async restoreLine() {
    const [line, s] = [this.before, this.security];
    if (!line) return;
    this.before = null;
    const moved = this.lines.some((l) => l.id === line.id);
    const done = await this.saveLine(moved ? line : { kind: line.kind, points: line.points }, true);
    // Meanwhile another line may have been deleted, or another security chosen.
    if (!done && !this.before && s === this.security) this.before = line;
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
    this.#downloading = 0;
    this.#exhausted = false;
    this.data = null; // never show the previous security's bars under a new name
    this.lines = [];
    this.before = null;
    this.readLines();
    await this.#run(() => this.#stored(s));
  }

  /** Downloads the bars again. The current chart stays until the new one is here. */
  async refresh(older = false, extra = 0) {
    const s = this.security;
    if (!s || this.busy || (older && !this.canExtend)) return;
    const depth = this.data?.depth ?? 1;
    const limit = older ? Math.min(8000, this.data!.bars.length + extra) : this.initialLimit;
    await this.#run(() => this.#download(s, older ? Math.min(8, depth * 2) : depth, limit));
    if (s === this.security) await this.readLines(); // new bars can come with a split
  }

  // Only prepend pages from the exact same immutable download, with the same indicators.
  async older(count: number) {
    const current = this.data;
    if (!current?.totalBars || this.busy || count <= 0) return;
    const skip = current.bars.length;
    if (skip >= current.totalBars) return this.refresh(true, count);
    const limit = Math.min(count, current.totalBars - skip);
    await this.#run(() => this.#api.GET('/api/v1/bar-sets/{id}/chart', {
      params: { path: { id: current.barSetId }, query: { ...query(this.settings), skip, limit } }
    }), current);
  }

  #params({ market, code }: Security, limit = this.initialLimit) {
    return { params: { path: { market, code }, query: { ...query(this.settings), limit } } };
  }

  async #stored(s: Security) {
    const same = this.data?.interval === this.settings.interval;
    const stored = await this.#api.GET('/api/v1/charts/{market}/{code}/latest', this.#params(s, same ? this.data?.bars.length : this.initialLimit));
    return stored.response.status === 404 ? this.#download(s) : stored;
  }

  #download(s: Security, depth = this.#downloading || 1, limit = this.initialLimit) {
    this.#downloading = depth;
    const { params } = this.#params(s, limit);
    return this.#api.POST('/api/v1/charts/{market}/{code}/bar-sets', {
      params: { ...params, query: { ...params.query, depth } }
    });
  }

  async #run(request: () => Promise<Answer>, newer?: Chart) {
    this.paging = !!newer;
    const id = ++this.#latest;
    this.busy = true;
    this.error = '';
    let data: Chart | undefined;
    let failed = '';
    try {
      const answer = await request();
      data = answer.data;
      if (data && newer && id === this.#latest) {
        const page = data;
        if (page.barSetId !== newer.barSetId || page.interval !== newer.interval || !page.bars.length ||
            page.bars.at(-1)!.date >= newer.bars[0]!.date) {
          throw new Error('Unexpected chart page');
        }
        data = {
          ...newer,
          bars: page.bars.concat(newer.bars),
          sma: newer.sma.map((s, i) => ({ ...s, values: page.sma[i]!.values.concat(s.values) })),
          indicators: newer.indicators.map((study, i) => ({
            ...study, lines: study.lines.map((line, j) => ({
              ...line, values: page.indicators[i]!.lines[j]!.values.concat(line.values)
            }))
          }))
        };
      }
      if (!data) failed = problemText(answer.error, answer.response);
    } catch {
      data = undefined;
      failed = OFFLINE;
    }
    if (id !== this.#latest) return; // another security was chosen meanwhile
    if (data) {
      if (this.#downloading) this.#exhausted = data.depth < this.#downloading;
      this.data = data;
    }
    this.error = failed;
    this.paging = false;
    this.busy = false;
    this.#downloading = 0;
  }
}
