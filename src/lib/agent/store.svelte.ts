import type { AgentRun, AgentStatus, Api } from '#lib/api/client.ts';
import { OFFLINE, problemText } from '#lib/portfolio/store.svelte.ts';

type Answer<T> = { data?: T; error?: { detail?: string; title?: string }; response: Response };

/** The topic of runs that look for strategies in papers. */
export const RESEARCH = 'research';

/** Questions to the agent. A run goes on in the server, so this only asks how it is doing. */
export class AgentStore {
  status = $state.raw<AgentStatus | null>(null);
  runs = $state.raw<AgentRun[]>([]); // newest first
  failed = $state('');
  busy = $state(false);
  #api: Api;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #closed = false;

  constructor(api: Api) {
    this.#api = api;
  }

  async #ask<T>(request: () => Promise<Answer<T>>): Promise<T | undefined> {
    try {
      const { data, error, response } = await request();
      this.failed = data ? '' : problemText(error, response);
      return data;
    } catch {
      this.failed = OFFLINE;
    }
  }

  #take(run: AgentRun) {
    this.runs = this.runs.some((r) => r.id === run.id) ? this.runs.map((r) => (r.id === run.id ? run : r)) : [run, ...this.runs];
  }

  async refresh() {
    const s = await this.#ask(() => this.#api.GET('/api/v1/agent'));
    if (s) this.status = s;
  }

  /** The status and past questions; follows one that is still under way. */
  async open() {
    await this.refresh();
    if (!this.status) return;
    const v = await this.#ask(() => this.#api.GET('/api/v1/agent/runs'));
    if (v) this.runs = v.items;
    if (this.status.running) this.#follow(this.status.running);
  }

  #follow(id: string) {
    clearTimeout(this.#timer);
    if (this.#closed) return;
    this.#timer = setTimeout(async () => {
      const run = await this.#ask(() => this.#api.GET('/api/v1/agent/runs/{id}', { params: { path: { id } } }));
      if (run) this.#take(run);
      if (!run || run.state === 'running') this.#follow(id);
      else await this.refresh();
    }, this.failed ? 5000 : 1000);
  }

  ask(q: { accountId: string; conversationId: string; question: string; topic: string }) {
    return this.#start(() => this.#api.POST('/api/v1/agent/runs', { body: q }));
  }

  /** Has the agent read the new papers and propose strategies. */
  propose() {
    return this.#start(() => this.#api.POST('/api/v1/research/candidates'));
  }

  async #start(request: () => Promise<Answer<AgentRun>>): Promise<AgentRun | undefined> {
    this.busy = true;
    const run = await this.#ask(request);
    this.busy = false;
    if (run) {
      this.#take(run);
      if (this.status) this.status = { ...this.status, running: run.id };
      this.#follow(run.id);
    }
    return run;
  }

  async cancel(id: string) {
    const run = await this.#ask(() => this.#api.POST('/api/v1/agent/runs/{id}/cancel', { params: { path: { id } } }));
    if (run) this.#take(run);
  }

  async setLimit(limitUsd: string): Promise<boolean> {
    this.busy = true;
    const s = await this.#ask(() => this.#api.PUT('/api/v1/agent/limit', { body: { base: this.status!.version, limitUsd } }));
    this.busy = false;
    if (s) this.status = s;
    return !!s;
  }

  close() {
    this.#closed = true;
    clearTimeout(this.#timer);
  }
}
