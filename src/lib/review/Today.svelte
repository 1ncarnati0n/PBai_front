<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import type { Api, Alert, History, TargetsView, ReturnsView } from '#lib/api/client.ts';
  import { KINDS } from '#lib/alerts/kinds.ts';
  import AccountError from '#lib/portfolio/AccountError.svelte';
  import type { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import { sameSecurity, type WatchlistStore } from '#lib/watchlist/store.svelte.ts';
  import type { PanelName } from '#lib/workspace/panels.ts';
  import type { Security } from '#lib/charts/store.svelte.ts';
  import { beyond, day, krw, pct, signClass, when } from '#lib/format.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import ShareBar from '#lib/ui/ShareBar.svelte';
  import SecurityMark from '#lib/watchlist/SecurityMark.svelte';
  import Notes from './Notes.svelte';
  import Trace from './Trace.svelte';

  let { api, store, watchlist, open, go, showChart }: {
    api: Api; store: PortfolioStore; watchlist: WatchlistStore; open: (name: PanelName) => void; go: (kind: Alert['kind']) => void; showChart: (s: Security) => void
  } = $props();
  const data = $derived(store.data);
  const daily = $derived(store.daily);
  const runState = { ok: '완료', incomplete: '자료 일부 누락', failed: '실패' };
  let today = $state(day());
  let width = $state(0);
  const visible = $derived(width > 0);
  let revision = $state(0);
  let retries = $state(0); // of everything that can fail; the return asks the broker, so only then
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
    void retries;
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
  let taking = $state(false); // asked for here: the record read every minute is busy as well
  const points = $derived(history?.points.slice(-30) ?? []);
  const drift = $derived(targets?.lines.filter((line) => line.state !== 'within') ?? []);
  // The notices stand among what to check.
  const returnReason = $derived(beyond(performance?.decision.reason, data?.quality.notices));
  const targetsReason = $derived(targets?.version && targets.decision.state === 'withheld' ? beyond(targets.decision.reason, data?.quality.notices) : '');
  const parts = $derived(data ? [
    { id: 'kr', label: '국내 트랙', pct: data.trackA.portfolioWeightPct, color: 'var(--color-foreground)' },
    { id: 'us', label: '미국 트랙', pct: data.trackB.portfolioWeightPct, color: 'var(--color-part-2)' }
  ] : []);

  function holdings(view: PortfolioStore['holdingsView']) {
    store.holdingsView = view;
    open('holdings');
  }

  // shortcut: a security neither held nor watched keeps its code; save its name with the note when that is common.
  const nameOf = (s: Pick<Security, 'market' | 'code'>) => [...(data?.holdings ?? []), ...(data?.hidden.holdings ?? []), ...watch].find((x) => sameSecurity(x, s))?.name;

  async function take() {
    taking = true;
    revision++;
    await store.capture();
    taking = false;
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
    void [revision, retries];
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

{#snippet arrow()}<span class="ml-1" aria-hidden="true">→</span>{/snippet}
<!-- With its time: an alert keeps the figures it was opened with. -->
{#snippet told(a: Alert)}{a.message} <span class="text-xs whitespace-nowrap text-muted-foreground">{when(a.openedAt)} 기준</span>{/snippet}
{#snippet over(name: string, now: string | null, than: string, state: string, onclick: () => void)}
  <button class="flex w-full flex-wrap items-center gap-x-2 rounded-md py-1 text-left hover:bg-muted" {onclick}>
    <span class="min-w-0 grow basis-24 wrap-anywhere">{name}</span>
    <span class="ml-auto flex items-center gap-2 text-xs tabular-nums"><span>{pct(now)} <span class="text-muted-foreground">/ {than}</span></span><span class="badge text-warn">{state}</span></span>
  </button>
{/snippet}

<div bind:clientWidth={width} class="@container h-full overflow-auto text-[13px] text-foreground" data-testid="today">
  <div class="mx-auto max-w-7xl space-y-4 p-4 @3xl:p-6">
    <header class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 class="text-xl font-semibold tracking-tight">오늘의 점검</h2>
        {#if data}<p class="mt-1 text-xs text-muted-foreground">{data.accountMasked} · {when(data.asOf)} 기준 (한국 시간)</p>{/if}
      </div>
      {#if data}<button class="btn btn-outline" disabled={store.busy} onclick={take}><Icon name="refresh" size={14} class={taking ? 'motion-safe:animate-spin' : ''} />{taking ? '받는 중…' : '계좌 새로 받기'}</button>{/if}
    </header>
    <AccountError {store} />
    {#if failed || performanceError}
      <p class="notice" role="status">{[failed, performanceError && '누적 수익률'].filter(Boolean).join(', ')} 자료를 불러오지 못했습니다. <button class="btn btn-outline ml-1" onclick={() => retries++}>다시 시도</button></p>
    {/if}
    {#if data}
      <section class="grid grid-cols-2 items-start gap-4 rounded-2xl bg-muted/55 p-5 tabular-nums @lg:grid-cols-3" aria-label="계좌 요약">
        <button class="group col-span-2 text-left @lg:col-span-1" onclick={() => holdings('holdings')}>
          <span class="text-muted-foreground group-hover:underline">총자산{data.quality.totalsComplete ? '' : ' · 부분 합계'}{data.hidden.holdings.length ? ' · 숨긴 종목 제외' : ''}{@render arrow()}</span>
          <strong class="mt-1 block text-xl tracking-tight @3xl:text-2xl">{krw(data.totalKrw)}원</strong>
        </button>
        <button class="group text-left" onclick={() => holdings('change')}>
          <span class="text-muted-foreground group-hover:underline">일간 손익{@render arrow()}</span>
          <strong class="mt-1 block text-base tracking-tight @lg:text-xl {signClass(data.dailyProfitLossKrw)}">{data.dailyProfitLossKrw == null ? '확인 불가' : krw(data.dailyProfitLossKrw, true) + '원'}</strong>
        </button>
        <button class="group text-left" onclick={() => holdings('returns')}>
          <span class="text-muted-foreground group-hover:underline">누적 수익률{performance?.decision.state === 'estimated' ? ' · 추정' : ''}{@render arrow()}</span>
          <strong class="mt-1 block text-base tracking-tight @lg:text-xl {signClass(performance?.return?.periodPct)}" data-testid="today-return">{performance?.return ? pct(performance.return.periodPct, true) : performanceError || (performance ? '확인 불가' : '조회 중…')}</strong>
        </button>
        <p class="col-span-full text-xs text-muted-foreground">
          보유 종목 평가 수익률 <span class={signClass(data.profitLossRatePct)}>{pct(data.profitLossRatePct, true)}</span>
          {#if performance?.return} · 누적 수익률은 <span class="whitespace-nowrap">{performance.since}부터</span> 입출금을 반영합니다.{/if}
          {#if returnReason}<span class="mt-1 block whitespace-pre-line text-warn">{returnReason}</span>{/if}
        </p>
      </section>
      <div class="grid items-start gap-4 @3xl:grid-cols-[1.2fr_1fr] @3xl:grid-rows-[auto_1fr]">
        <section class="card min-w-0 p-4 @3xl:col-start-2 @3xl:row-start-1">
          <div class="mb-2 flex items-center justify-between"><h3 class="font-semibold">확인할 항목</h3><button class="btn text-xs text-muted-foreground" onclick={() => holdings('targets')}>목표 비중 →</button></div>
          <div class="space-y-1">
            <!-- What makes every figure uncertain, then what is past the user's own limits. Each leads to where it can be changed. -->
            {#each data.quality.notices as text}<p class="py-1 text-warn">{text}</p>{/each}
            {#each alerts.filter((a) => !((a.kind === 'drift' && drift.length) || (a.kind === 'concentration' && data?.concentration.breaches.length))) as alert (alert.id)}
              {#if alert.kind === 'capture'}<p class="py-1 text-warn">{@render told(alert)}</p>
              {:else}
                <button class="flex w-full items-start gap-2 rounded-md py-1 text-left hover:bg-muted" title="{KINDS[alert.kind].place} 보기" onclick={() => go(alert.kind)}>
                  <span class="min-w-0 flex-1">{@render told(alert)}</span><span class="badge text-warn">{KINDS[alert.kind].label}</span>
                </button>
              {/if}
            {/each}
            {#each data.concentration.breaches as b (b.underlying)}
              {@render over(b.label, b.grossPct, `한도 ${pct(b.limitPct)}`, '한도 초과', () => holdings('underlyings'))}
            {/each}
            {#if targetsReason}<p class="py-1 whitespace-pre-line text-warn">{targetsReason}</p>{/if}
            {#each drift.slice(0, 4) as line (line.id)}
              {@render over(line.label || '현금', line.currentPct, `목표 ${pct(line.targetPct)}`, line.state === 'over' ? '많음' : '모자람', () => holdings('targets'))}
            {/each}
            {#if drift.length > 4}<button class="text-xs text-muted-foreground hover:underline" onclick={() => holdings('targets')}>목표 이탈 {drift.length}개 모두 보기 →</button>{/if}
            {#if loading && !targets}<p class="text-muted-foreground">불러오는 중…</p>{/if}
            {#if targets && !targets.version}<button class="text-muted-foreground hover:underline" onclick={() => holdings('targets')}>목표 비중을 정하면 이탈 여부를 확인할 수 있습니다.</button>
            {:else if targets?.decision.state === 'allowed' && !drift.length && !alerts.length && !data.quality.notices.length && !data.concentration.breaches.length && !failed}
              <p class="text-muted-foreground">현재 목표 비중 범위 안에 있습니다.</p>
            {/if}
          </div>
        </section>
        <div class="contents @3xl:col-start-1 @3xl:row-span-2 @3xl:row-start-1 @3xl:grid @3xl:min-w-0 @3xl:gap-4">
          <section class="card p-4">
            <div class="flex items-center justify-between"><h3 class="font-semibold">자산 추이</h3><button class="btn text-xs text-muted-foreground" onclick={() => holdings('trend')}>전체 추이 →</button></div>
            {#if points.length >= 2}
              <Trace values={points.map((p) => p.totalKrw)} label="최근 총자산 추이" />
              <div class="flex justify-between text-xs text-muted-foreground"><span>{points[0]?.date}</span><span>입출금 포함</span><span>{points.at(-1)?.date}</span></div>
              {#if history?.incompleteDays.length}<p class="mt-1 text-xs text-muted-foreground">자료가 모자라 뺀 날 {history.incompleteDays.length}일</p>{/if}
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
              <button class="mt-3 text-left text-xs text-muted-foreground hover:underline" onclick={() => open('classification')}>달러 노출 {pct(data.currencyExposure.usdEffectivePct)} · 분류 확인 →</button>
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
        <div class="contents @3xl:col-start-2 @3xl:grid @3xl:min-w-0 @3xl:gap-4">
          {#if visible}
            {#key data.accountId}
              <Notes {api} {store} account={data.accountId} {nameOf} {showChart} {today} />
            {/key}
          {/if}
          {#if watch.length || watchlist.error}
            <section class="card min-w-0 p-4">
              <div class="flex flex-wrap items-center justify-between gap-1">
                <h3 class="font-semibold">관심종목 시세</h3>
                {#if watchlist.quotesAsOf}<span class="text-xs text-muted-foreground">{when(watchlist.quotesAsOf)} 기준</span>{/if}
              </div>
              {#if watchlist.error || watchlist.quoteError}<p class="mt-2 text-warn">최신 자료를 불러오지 못했습니다. <button class="btn btn-outline ml-1" onclick={() => watchlist.open()}>다시 시도</button></p>{/if}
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
              <p class="mt-2 text-xs {daily.last.state === 'ok' ? 'text-muted-foreground' : 'text-warn'}">{when(daily.last.at)} · {runState[daily.last.state]} {daily.last.detail}</p>
            {/if}
            {#if daily?.missing?.length}<p class="mt-2 text-warn">실행 기록이 없는 날 · {daily.missing.join(', ')}</p>{/if}
            {#if daily?.runs?.length}
              <details class="mt-2 text-xs"><summary class="cursor-pointer">최근 실행 {daily.runs.length}건</summary>
                <ul class="mt-2 max-h-48 divide-y divide-border overflow-auto">{#each daily.runs as run}
                  <li class="py-2">{when(run.at)} · {runState[run.state]} · {run.attempts}회 시도 {run.detail}</li>
                {/each}</ul>
              </details>
            {:else if daily}<p class="mt-2 text-xs text-muted-foreground">저장된 실행 기록이 없습니다.</p>{/if}
          </section>
        </div>
      </div>
    {:else if !store.error}<p class="text-muted-foreground" role="status">불러오는 중…</p>
    {/if}
  </div>
</div>
