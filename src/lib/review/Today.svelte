<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import type { Api, Alert, History, TargetsView, ReturnsView } from '#lib/api/client.ts';
  import type { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import type { WatchlistStore } from '#lib/watchlist/store.svelte.ts';
  import type { PanelName } from '#lib/workspace/panels.ts';
  import type { Security } from '#lib/charts/store.svelte.ts';
  import { krw, pct, signClass } from '#lib/format.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import ShareBar from '#lib/ui/ShareBar.svelte';
  import SecurityMark from '#lib/watchlist/SecurityMark.svelte';
  import Notes from './Notes.svelte';
  import Trace from './Trace.svelte';

  let { api, store, watchlist, open, showChart }: {
    api: Api; store: PortfolioStore; watchlist: WatchlistStore; open: (name: PanelName) => void; showChart: (s: Security) => void
  } = $props();
  const data = $derived(store.data);
  const daily = $derived(store.daily);
  const runState = { ok: '완료', incomplete: '자료 일부 누락', failed: '실패' };
  const date = (value: string) => new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' });
  const day = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
  let today = $state(day());
  let width = $state(0);
  const visible = $derived(width > 0);
  let revision = $state(0);
  let history = $state.raw<History>();
  let alerts = $state.raw<Alert[]>([]);
  const watch = $derived(watchlist.items ?? []);
  let performance = $state.raw<ReturnsView>();
  let performanceError = $state('');
  const accountID = $derived(data?.accountId ?? '');
  // Hiding a holding leaves the snapshot as it is, so the ID alone would keep the old return.
  const basis = $derived(visible && data ? [data.snapshotId, ...data.hidden.holdings.map((h) => h.market + h.code)].join(' ') : '');

  // Read the ledger once per basis. An old response must never appear on a newer account.
  $effect(() => {
    if (!basis) return;
    let stale = false;
    performance = undefined;
    performanceError = '';
    const params = { path: { account: accountID } };
    api.GET('/api/v1/accounts/{account}/returns', { params }).then(({ data: result }) => {
      if (stale) return;
      if (result && result.asOf === data?.asOf) performance = result;
      else performanceError = '확인 불가';
    }).catch(() => { if (!stale) performanceError = '확인 불가'; });
    return () => { stale = true; };
  });
  let targets = $state.raw<TargetsView>();
  let failed = $state('');
  let loading = $state(true);
  const points = $derived(history?.points.slice(-30) ?? []);
  const drift = $derived(targets?.lines.filter((line) => line.state !== 'within') ?? []);
  const parts = $derived(data ? [
    { id: 'kr', label: '국내 트랙', pct: data.trackA.portfolioWeightPct, color: 'var(--color-foreground)' },
    { id: 'us', label: '미국 트랙', pct: data.trackB.portfolioWeightPct, color: 'var(--color-part-2)' }
  ] : []);

  function holdings(view: PortfolioStore['holdingsView']) {
    store.holdingsView = view;
    open('holdings');
  }

  function refreshWatch() {
    if (!watchlist.items && !watchlist.busy) void watchlist.open();
    else if (!watchlist.quoting && (!watchlist.quotesAsOf || Date.now() - Date.parse(watchlist.quotesAsOf) > 30000)) void watchlist.refreshQuotes();
  }

  onMount(() => {
    void store.open();
    const timer = setInterval(() => {
      if (visible && !document.hidden) {
        today = day();
        void store.readLatest();
      }
    }, 60000);
    return () => clearInterval(timer);
  });

  $effect(() => {
    if (!visible || !data) return;
    const account = data.accountId;
    void revision;
    untrack(refreshWatch);
    const ctrl = new AbortController();
    const signal = ctrl.signal;
    loading = true;
    Promise.all([
      store.history(account), store.targets(account),
      api.GET('/api/v1/alerts', { signal }).catch(() => undefined)
    ]).then(([h, t, a]) => {
      if (signal.aborted) return;
      history = h.view ?? undefined;
      targets = t.view ?? undefined;
      alerts = a?.data?.alerts.filter((item) => !item.closedAt && (!item.accountId || item.accountId === account)) ?? [];
      failed = [!h.view && '자산 추이', !t.view && '목표', !a?.data && '알림'].filter(Boolean).join(', ');
      loading = false;
    });
    return () => ctrl.abort();
  });
</script>

<div bind:clientWidth={width} class="@container h-full overflow-auto text-[13px] text-foreground" data-testid="today">
  <div class="mx-auto max-w-7xl space-y-4 p-4 @3xl:p-6">
    <header class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 class="text-xl font-semibold tracking-tight">오늘의 점검</h2>
        {#if data}<p class="mt-1 text-xs text-muted-foreground">{data.accountMasked} · {date(data.asOf)} 기준 (한국 시간)</p>{/if}
      </div>
      <button class="btn btn-outline" disabled={store.busy} onclick={() => { revision++; void (data ? store.capture() : store.open()); }}><Icon name="refresh" size={14} />계좌 갱신</button>
    </header>
    {#if store.error}<p class="notice" role="alert">{store.error}</p>{/if}
    {#if failed}<p class="notice" role="status">{failed} 자료를 불러오지 못했습니다. <button class="underline" onclick={() => revision++}>다시 읽기</button></p>{/if}
    {#if data}
      <section class="grid grid-cols-2 gap-4 rounded-2xl bg-muted/55 p-5 tabular-nums @lg:grid-cols-3" aria-label="계좌 요약">
        <button class="col-span-2 text-left @lg:col-span-1" onclick={() => holdings('holdings')}>
          <span class="text-muted-foreground">총자산 {data.quality.totalsComplete ? '' : '· 부분 합계'} {data.hidden.holdings.length ? '· 숨긴 종목 제외' : ''}</span>
          <strong class="mt-1 block text-xl tracking-tight @3xl:text-2xl">{krw(data.totalKrw)}원</strong>
        </button>
        <button class="text-left" onclick={() => holdings('change')}>
          <span class="text-muted-foreground">일간 손익</span>
          <strong class="mt-1 block text-base tracking-tight @lg:text-xl {signClass(data.dailyProfitLossKrw)}">{data.dailyProfitLossKrw == null ? '확인 불가' : krw(data.dailyProfitLossKrw, true) + '원'}</strong>
        </button>
        <button class="text-left" onclick={() => holdings('returns')}>
          <span class="text-muted-foreground">누적 수익률 {performance?.decision.state === 'estimated' ? '· 추정' : ''}</span>
          <strong class="mt-1 block text-base tracking-tight @lg:text-xl {signClass(performance?.return?.periodPct)}" data-testid="today-return">{performance?.return ? pct(performance.return.periodPct, true) : performanceError || (performance ? '확인 불가' : '조회 중…')}</strong>
        </button>
        <p class="col-span-full text-xs text-muted-foreground">
          보유 종목 평가 수익률 <span class={signClass(data.profitLossRatePct)}>{pct(data.profitLossRatePct, true)}</span>
          {#if performance?.return} · 누적 수익률은 {performance.since}부터 입출금을 반영합니다.{/if}
          {#if performance?.decision.reason}<span class="mt-1 block text-warn">{performance.decision.reason}</span>{/if}
        </p>
      </section>
      <div class="grid items-start gap-4 @3xl:grid-cols-[1.2fr_1fr]">
        <div class="contents @3xl:grid @3xl:min-w-0 @3xl:gap-4">
          <section class="card p-4">
            <div class="flex items-center justify-between"><h3 class="font-semibold">자산 추이</h3><button class="btn text-xs text-muted-foreground" onclick={() => holdings('trend')}>전체 추이 →</button></div>
            {#if points.length >= 2}
              <Trace values={points.map((p) => p.totalKrw)} label="최근 총자산 추이" />
              <div class="flex justify-between text-xs text-muted-foreground"><span>{points[0]?.date}</span><span>입출금 포함</span><span>{points.at(-1)?.date}</span></div>
            {:else}
              <p class="my-5 text-muted-foreground">{loading ? '기록을 불러오는 중…' : history ? '두 날짜 이상 정상 기록이 쌓이면 추이를 표시합니다.' : '기록을 읽을 수 없습니다.'}</p>
            {/if}
            <div class="mt-4 border-t border-border pt-4">
              <div class="mb-3 flex flex-wrap justify-between gap-1 tabular-nums">
                {#each parts as part (part.id)}
                  <span><span class="mr-1 inline-block size-2 rounded-full" style:background={part.color}></span>{part.label} {pct(part.pct)}</span>
                {/each}
              </div>
              <ShareBar {parts} />
              <button class="mt-3 text-left text-xs text-muted-foreground hover:underline" onclick={() => open('classification')}>달러 실효 노출 {pct(data.currencyExposure.usdEffectivePct)} · 분류 확인 →</button>
            </div>
          </section>
          <section class="card order-last min-w-0 p-4">
            <div class="mb-2 flex items-center justify-between">
              <h3 class="font-semibold">보유 상위 종목</h3>
              <button class="btn text-xs text-muted-foreground" onclick={() => holdings('holdings')}>전체 보유 →</button>
            </div>
            {#each data.holdings.slice(0, 5) as h (h.market + h.code)}
              <button class="flex w-full items-center gap-3 rounded-lg px-1 py-2 text-left hover:bg-muted" onclick={() => showChart(h)}>
                <SecurityMark security={h} />
                <span class="min-w-0 flex-1 truncate">{h.name}<span class="block text-xs text-muted-foreground">{h.code}</span></span>
                <span class="text-right tabular-nums">{krw(h.evaluationKrw)}원<span class="block text-xs {signClass(h.dailyProfitLossRatePct)}">일간 {pct(h.dailyProfitLossRatePct, true)}</span></span>
              </button>
            {:else}<p class="text-muted-foreground">보유 종목이 없습니다.</p>{/each}

          </section>
        </div>
        <div class="contents @3xl:grid @3xl:min-w-0 @3xl:gap-4">
          <section class="card p-4">
            <div class="mb-2 flex items-center justify-between"><h3 class="font-semibold">확인할 항목</h3><button class="btn text-xs text-muted-foreground" onclick={() => holdings('targets')}>목표 비중 →</button></div>
            <div class="space-y-2">
              {#each data.quality.notices as text}<p class="text-warn">{text}</p>{/each}
              {#if data.quality.fxEstimated}<p class="text-warn">환율이 추정값이라 원화 평가가 달라질 수 있습니다.</p>{/if}
              {#if history?.incompleteDays.length}<p class="text-warn">자료 부족으로 추이에서 제외된 날 {history.incompleteDays.length}일</p>{/if}
              {#if targets?.version && targets.decision.state === 'withheld'}<p class="text-warn">{targets.decision.reason}</p>{/if}
              {#each drift.slice(0, 4) as line (line.id)}
                <button class="flex w-full items-center gap-2 rounded-md py-1 text-left hover:bg-muted" onclick={() => holdings('targets')}>
                  <span class="min-w-0 flex-1 truncate">{line.label || '현금'}</span>
                  <span class="text-right text-xs tabular-nums">{pct(line.currentPct)} <span class="text-muted-foreground">/ 목표 {pct(line.targetPct)}</span></span>
                  <span class="badge text-warn">{line.state === 'over' ? '초과' : '미달'}</span>
                </button>
              {/each}
              {#if drift.length > 4}<button class="text-xs text-muted-foreground hover:underline" onclick={() => holdings('targets')}>목표 이탈 {drift.length}개 모두 보기 →</button>{/if}
              {#each data.concentration.breaches as breach}
                <button class="block text-left hover:underline" onclick={() => holdings('underlyings')}>{breach.label} 집중 한도 초과 · {pct(breach.grossPct)} / 한도 {pct(breach.limitPct)}</button>
              {/each}
              {#each alerts.filter((a) => !((a.kind === 'drift' && drift.length) || (a.kind === 'concentration' && data?.concentration.breaches.length))) as alert (alert.id)}
                <p class="text-warn">{alert.message}</p>
              {/each}
              {#if targets && !targets.version}<button class="text-muted-foreground hover:underline" onclick={() => holdings('targets')}>목표 비중을 정하면 이탈 여부를 확인할 수 있습니다.</button>
              {:else if targets?.decision.state === 'allowed' && !drift.length && !alerts.length && !data.quality.notices.length && !data.concentration.breaches.length && !failed}
                <p class="text-muted-foreground">현재 목표 비중 범위 안에 있습니다.</p>
              {/if}
            </div>
          </section>
          {#if visible}
            {#key data.accountId}
              <Notes {api} {store} account={data.accountId} {showChart} {today} />
            {/key}
          {/if}
          {#if watch.length || watchlist.error}
            <section class="card min-w-0 p-4">
              <div class="flex flex-wrap items-center justify-between gap-1">
                <h3 class="font-semibold">관심종목 시세</h3>
                {#if watchlist.quotesAsOf}<span class="text-xs text-muted-foreground">{date(watchlist.quotesAsOf)} 기준</span>{/if}
              </div>
              {#if watchlist.error || watchlist.quoteError}<p class="mt-2 text-warn">최신 자료를 불러오지 못했습니다. <button class="underline" onclick={() => watchlist.open()}>다시 읽기</button></p>{/if}
              <div class="mt-2 max-h-48 overflow-auto">
                {#each watch as item (item.market + item.code)}
                  {const quote = $derived(watchlist.quote(item))}
                  <button class="flex w-full items-center gap-2 rounded-lg px-1 py-2 text-left hover:bg-muted" onclick={() => showChart(item)}>
                    <SecurityMark security={item} />
                    <span class="min-w-0 flex-1 truncate">{item.name}</span>
                    <span class="tabular-nums {signClass(quote?.changeRatePct)}">{pct(quote?.changeRatePct, true)}</span>
                  </button>
                {/each}
              </div>
            </section>
          {/if}
          <section class="card p-4">
            <header class="flex items-center justify-between gap-2"><h3 class="font-semibold">자동 기록</h3><span class="text-xs text-muted-foreground">{daily ? daily.enabled ? '매일 ' + daily.at + ' 한국 시간' : '꺼짐' : '상태 확인 불가'}</span></header>
            {#if daily?.last}
              <p class="mt-2 text-xs {daily.last.state === 'ok' ? 'text-muted-foreground' : 'text-warn'}">{date(daily.last.at)} · {runState[daily.last.state]} {daily.last.detail}</p>
            {/if}
            {#if daily?.missing?.length}<p class="mt-2 text-warn">실행 기록이 없는 날 · {daily.missing.join(', ')}</p>{/if}
            {#if daily?.runs?.length}
              <details class="mt-2 text-xs"><summary class="cursor-pointer">최근 실행 {daily.runs.length}건</summary>
                <ul class="mt-2 max-h-48 divide-y divide-border overflow-auto">{#each daily.runs as run}
                  <li class="py-2">{date(run.at)} · {runState[run.state]} · {run.attempts}회 시도 {run.detail}</li>
                {/each}</ul>
              </details>
            {:else}<p class="mt-2 text-xs text-muted-foreground">저장된 실행 기록이 없습니다.</p>{/if}
          </section>
        </div>
      </div>
    {/if}
  </div>
</div>
