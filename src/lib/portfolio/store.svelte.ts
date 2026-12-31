import type { Api, Assigned, ChangeView, DailyCapture, History, LedgerView, Portfolio, RestView, ReturnsView, RiskView, Targets, TargetsView, RebalanceScenario, RebalanceView, ContributionView } from '#lib/api/client.ts';
import type { TargetDraft } from './targets.ts';

type Problem = { detail?: string; title?: string };
export type NoteDraft = { reason: string; condition: string; reviewDate: string };

export const OFFLINE = '서버에 연결할 수 없습니다.';
/** Without the backend's opening words, which only say again that it failed. */
export const problemText = (e: Problem | undefined, r: Response) =>
  (e?.detail ?? e?.title ?? `서버가 ${r.status}로 응답했습니다.`).replace(/^요청을 처리할 수 없습니다: /, '');

/** The tabs of the holdings panel. */
export const HOLDINGS_VIEWS = [
  { id: 'holdings', label: '종목별' },
  { id: 'underlyings', label: '자산별' },
  { id: 'targets', label: '목표' },
  { id: 'returns', label: '성과' },
  { id: 'change', label: '변화' },
  { id: 'trend', label: '추이' }
] as const;

/**
 * The portfolio as recorded, shared by every panel so that they never show
 * different numbers. Assumptions do not belong here.
 *
 * One request at a time (`busy`): a capture answered with the old
 * classification must not land on top of one just saved.
 */
export class PortfolioStore {
  data = $state.raw<Portfolio | null>(null);
  error = $state('');
  notesRevision = $state(0);
  /** Typed but not saved, so that another view, a closed panel or another security does not lose it. */
  targetDraft = $state<TargetDraft | null>(null);
  readonly noteDrafts = new Map<string, NoteDraft>(); // by account and security
  holdingsView = $state<(typeof HOLDINGS_VIEWS)[number]['id']>('holdings');
  /** Whether the server records the account by itself; null until read or when it cannot be read. */
  daily = $state.raw<DailyCapture | null>(null);
  busy = $state(false);
  #api: Api;

  constructor(api: Api) {
    this.#api = api;
  }

  /** Reads the stored snapshot, once however many panels ask. */
  async open() {
    void this.#readDaily();
    if (!this.data) await this.#run(() => this.#api.GET('/api/v1/portfolio'));
  }

  /** Pick up automatic records without asking the broker for a new reading. */
  async readLatest() {
    const account = this.data?.accountId;
    if (!account) return this.open();
    void this.#readDaily();
    await this.#run(() => this.#api.GET('/api/v1/accounts/{account}/analytics/latest', { params: { path: { account } } }));
  }

  /** Asks the broker for a new snapshot. */
  async capture() {
    const account = this.data?.accountId;
    void this.#readDaily();
    if (account) await this.#run(() => this.#api.POST('/api/v1/accounts/{account}/snapshots', { params: { path: { account } } }));
  }

  /** Saves a manual classification. Returns an error message, '' when saved. */
  classify({ market, code, assetClass, fxExposure }: Assigned): Promise<string> {
    return this.#change(async () => {
      const { error, response } = await this.#api.PUT('/api/v1/classifications/{market}/{code}', {
        params: { path: { market, code } },
        body: { assetClass, fxExposure }
      });
      return response.ok ? '' : problemText(error, response);
    });
  }

  /** Removes a manual classification so the rules decide again. */
  unclassify(market: Assigned['market'], code: string): Promise<string> {
    return this.#change(async () => {
      const { error, response } = await this.#api.DELETE('/api/v1/classifications/{market}/{code}', {
        params: { path: { market, code } }
      });
      // 404: already gone, which is what was asked for.
      return response.ok || response.status === 404 ? '' : problemText(error, response);
    });
  }

  /** Leaves a holding out of every figure of the account. Returns an error message, '' when saved. */
  hide(market: Assigned['market'], code: string): Promise<string> {
    return this.#change(async () => {
      const { error, response } = await this.#api.PUT('/api/v1/accounts/{account}/hidden/{market}/{code}', { params: { path: { account: this.data!.accountId, market, code } } });
      return response.ok ? '' : problemText(error, response);
    });
  }

  /** Counts a hidden holding again. */
  include(market: Assigned['market'], code: string): Promise<string> {
    return this.#change(async () => {
      const { error, response } = await this.#api.DELETE('/api/v1/accounts/{account}/hidden/{market}/{code}', { params: { path: { account: this.data!.accountId, market, code } } });
      return response.ok || response.status === 404 ? '' : problemText(error, response);
    });
  }

  /** Saves what a security follows. Returns an error message, '' when saved. */
  follow(market: Assigned['market'], code: string, underlying: string): Promise<string> {
    return this.#change(async () => {
      const { error, response } = await this.#api.PUT('/api/v1/underlyings/{market}/{code}', {
        params: { path: { market, code } },
        body: { underlying }
      });
      return response.ok ? '' : problemText(error, response);
    });
  }

  /** Removes a saved choice so the rules decide again. */
  unfollow(market: Assigned['market'], code: string): Promise<string> {
    return this.#change(async () => {
      const { error, response } = await this.#api.DELETE('/api/v1/underlyings/{market}/{code}', { params: { path: { market, code } } });
      return response.ok || response.status === 404 ? '' : problemText(error, response);
    });
  }

  /** Sets the limit on one underlying's exposure, or on all others with 'default'. */
  setLimit(underlying: string, maxPct: string): Promise<string> {
    return this.#change(async () => {
      const { error, response } = await this.#api.PUT('/api/v1/concentration-limits', { body: { underlying, maxPct } });
      return response.ok ? '' : problemText(error, response);
    });
  }

  removeLimit(underlying: string): Promise<string> {
    return this.#change(async () => {
      const { error, response } = await this.#api.DELETE('/api/v1/concentration-limits', { params: { query: { underlying } } });
      return response.ok || response.status === 404 ? '' : problemText(error, response);
    });
  }

  /** What changed up to snapshot `id`; an empty `from` lets the backend choose the start. A read: it does not wait for `busy`. */
  async change(id: string, from: string): Promise<{ view: ChangeView | null; error: string }> {
    try {
      const { data, error, response } = await this.#api.GET('/api/v1/snapshots/{id}/change', {
        params: { path: { id }, query: from ? { from } : {} }
      });
      return data ? { view: data, error: '' } : { view: null, error: problemText(error, response) };
    } catch {
      return { view: null, error: OFFLINE };
    }
  }

  /** One point per day of the account's stored snapshots. A read: it does not wait for `busy`. */
  async history(account: string): Promise<{ view: History | null; error: string }> {
    try {
      const { data, error, response } = await this.#api.GET('/api/v1/accounts/{account}/history', { params: { path: { account } } });
      return data ? { view: data, error: '' } : { view: null, error: problemText(error, response) };
    } catch {
      return { view: null, error: OFFLINE };
    }
  }

  /** What went in and out since the account was opened. The backend asks the broker, so it can be slow; it does not wait for `busy`. */
  async ledger(account: string): Promise<{ view: LedgerView | null; error: string }> {
    try {
      const { data, error, response } = await this.#api.GET('/api/v1/accounts/{account}/ledger', { params: { path: { account } } });
      return data ? { view: data, error: '' } : { view: null, error: problemText(error, response) };
    } catch {
      return { view: null, error: OFFLINE };
    }
  }

  /** The account's target weights and its drift from them. These three do not touch `data`, so none waits for `busy`. */
  targets(account: string) {
    return this.#ask<TargetsView>(() => this.#api.GET('/api/v1/accounts/{account}/targets', { params: { path: { account } } }));
  }

  /** Saves a new version on top of `base`. Status 428: above the cap on risky assets, so ask the user and send `confirmed`. */
  saveTargets(account: string, base: number, targets: Targets, confirmed: boolean) {
    return this.#ask<TargetsView>(() =>
      this.#api.PUT('/api/v1/accounts/{account}/targets', { params: { path: { account } }, body: { baseVersion: base, confirmed, targets } })
    );
  }

  /** Simulate against the exact snapshot and targets shown. */
  previewRebalance(account: string, snapshotId: string, version: number, costs: RebalanceView['costs'], scenario: RebalanceScenario) {
    return this.#ask<RebalanceView>(() =>
      this.#api.POST('/api/v1/accounts/{account}/targets/preview', { params: { path: { account } }, body: { snapshotId, version, costs, scenario } })
    );
  }

  /** How to split an amount over what is short of its target. Saves nothing. */
  contribution(account: string, amountKrw: string, source: ContributionView['source']) {
    return this.#ask<ContributionView>(() =>
      this.#api.GET('/api/v1/accounts/{account}/targets/contribution', { params: { path: { account }, query: { amountKrw, source } } })
    );
  }

  /** The return on the money put in, and the same money in one Korean-listed fund. Asks the broker for the record, as the ledger does. */
  returns(account: string, benchmark: string) {
    return this.#ask<ReturnsView>(() => this.#api.GET('/api/v1/accounts/{account}/returns', { params: { path: { account }, query: { benchmark } } }));
  }

  /** How far the account is below its highest point, and how much it moves. */
  risk(account: string) {
    return this.#ask<RiskView>(() => this.#api.GET('/api/v1/accounts/{account}/risk', { params: { path: { account } } }));
  }

  /** What the rest of a change is made of. */
  changeRest(id: string, from: string) {
    return this.#ask<RestView>(() => this.#api.GET('/api/v1/snapshots/{id}/change/rest', { params: { path: { id }, query: { from } } }));
  }

  /** Downloads and stores about eight years of a security's daily bars. Returns an error message, '' when stored. */
  async captureBars(market: 'KR' | 'US', code: string) {
    return (await this.#ask(() => this.#api.POST('/api/v1/charts/{market}/{code}/bar-sets', { params: { path: { market, code }, query: { limit: 1, depth: 2 } } }))).error;
  }

  async #ask<T>(request: () => Promise<{ data?: T; error?: Problem; response: Response }>): Promise<{ view: T | null; error: string; status: number }> {
    try {
      const { data, error, response } = await request();
      return { view: data ?? null, error: data ? '' : problemText(error, response), status: response.status };
    } catch {
      return { view: null, error: OFFLINE, status: 0 };
    }
  }

  // Only a note on the screen: a failure here must not block the portfolio.
  async #readDaily() {
    try {
      this.daily = (await this.#api.GET('/api/v1/jobs/daily-capture')).data ?? null;
    } catch {
      this.daily = null;
    }
  }

  async #change(send: () => Promise<string>): Promise<string> {
    const id = this.data?.snapshotId;
    if (this.busy || !id) return '다른 요청을 처리하는 중입니다.';
    this.busy = true;
    try {
      const failed = await send();
      if (failed) return failed;
    } catch {
      return OFFLINE;
    } finally {
      this.busy = false;
    }
    // The same snapshot under the new classification; the broker is not called.
    await this.#run(() => this.#api.GET('/api/v1/snapshots/{id}/analytics', { params: { path: { id } } }));
    return '';
  }

  async #run(request: () => Promise<{ data?: Portfolio; error?: Problem; response: Response }>) {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      const { data, error, response } = await request();
      if (data) this.data = data;
      else this.error = problemText(error, response);
    } catch {
      this.error = OFFLINE;
    } finally {
      this.busy = false;
    }
  }
}
