<script lang="ts">
  import { onMount } from 'svelte';
  import type { Portfolio } from '#lib/api/client.ts';
  import { krw, native, pct, qty, signClass, usd } from '#lib/format.ts';
  import type { Security } from '#lib/charts/store.svelte.ts';
  import type { PortfolioStore } from './store.svelte.ts';
  import Breaches from './Breaches.svelte';
  import Change from './Change.svelte';
  import Trend from './Trend.svelte';
  import Underlyings from './Underlyings.svelte';

  type Track = Portfolio['trackA'];
  type AssetClass = Track['assetClasses'][number]['assetClass'];

  // Exhaustive Records: a new enum value in the contract fails svelte-check here.
  const TRACK: Record<Track['track'], string> = { krw_track: '국내 트랙', usd_direct_track: '미국 트랙' };
  const ASSET_CLASS: Record<AssetClass, string> = {
    kr_equity: '국내 주식',
    kr_listed_global_etf: '국내 상장 해외 ETF',
    krw_cash: '원화 현금',
    us_equity: '미국 주식',
    us_etf: '미국 ETF',
    usd_cash: '달러 현금'
  };
  const FX_SOURCE: Record<Portfolio['quality']['fxSource'], string> = {
    fetched: '조회',
    config_fallback: '설정값',
    unknown: '출처 모름'
  };

  let { store, onclassify, onchart }: { store: PortfolioStore; onclassify: () => void; onchart: (s: Security) => void } = $props();
  const data = $derived(store.data);
  const daily = $derived(store.daily);
  const DAILY = { incomplete: '자동 기록에 빠진 자료가 있습니다', failed: '자동 기록 실패' } as const;
  const exposure = $derived(data?.marketExposure);
  // Compared as strings of the backend's own rounding: they differ only with an inverse fund.
  const hasInverse = $derived(!!exposure && exposure.netPct !== exposure.grossPct);

  let view = $state<'holdings' | 'underlyings' | 'change' | 'trend'>('holdings');
  const VIEWS = [
    { id: 'holdings', label: '종목별' },
    { id: 'underlyings', label: '자산별' },
    { id: 'change', label: '변화' },
    { id: 'trend', label: '추이' }
  ] as const;

  // Opening the panel reads the stored snapshot; only 새로고침 asks the broker for a new one.
  onMount(() => store.open());
</script>

{#snippet track(t: Track)}
  <section class="min-w-56 flex-1 rounded border border-zinc-800 p-3" data-testid="track-{t.track}">
    <header class="flex items-baseline justify-between">
      <h3 class="font-medium text-zinc-100">{TRACK[t.track]}</h3>
      <span class="text-zinc-400">비중 {pct(t.portfolioWeightPct)}</span>
    </header>
    <p class="mt-1 text-base text-zinc-100 tabular-nums">
      {krw(t.totalKrw)}원{#if t.totalUsd != null}<span class="ml-1 text-xs text-zinc-400">(${usd(t.totalUsd)})</span>{/if}
    </p>
    <p class="tabular-nums {signClass(t.profitLossKrw)}">
      {krw(t.profitLossKrw, true)}원 · {pct(t.profitLossRatePct, true)}
    </p>
    <ul class="mt-2 space-y-0.5 text-zinc-300">
      {#each t.assetClasses as a (a.assetClass)}
        <li class="flex justify-between gap-3 tabular-nums">
          <span>{ASSET_CLASS[a.assetClass]}</span>
          <span>{krw(a.valueKrw)} · {pct(a.trackWeightPct)}</span>
        </li>
      {/each}
    </ul>
  </section>
{/snippet}

<div class="h-full overflow-auto p-3 text-xs text-zinc-300">
  {#if store.error}
    <p role="alert" class="mb-2 text-red-300">포트폴리오를 읽지 못했습니다: {store.error}</p>
  {/if}

  {#if data}
    <div class="mb-3 flex flex-wrap items-end gap-x-6 gap-y-2">
      <div>
        <p class="text-zinc-400">
          총평가 {#if !data.quality.totalsComplete}<span class="rounded bg-amber-500/20 px-1 text-amber-200">부분 합계</span>{/if}
        </p>
        <p class="text-xl font-semibold text-zinc-100 tabular-nums" data-testid="total-krw">{krw(data.totalKrw)}원</p>
      </div>
      <div>
        <p class="text-zinc-400">손익</p>
        <p class="text-sm tabular-nums {signClass(data.profitLossKrw)}">
          {krw(data.profitLossKrw, true)}원 · {pct(data.profitLossRatePct, true)}
        </p>
      </div>
      {#if exposure}
        <div>
          <p class="text-zinc-400">시장 노출{exposure.leveraged ? ' (배수 반영)' : ''}</p>
          <p class="text-sm tabular-nums" data-testid="market-exposure">
            {exposure.grossPct == null ? '배수를 몰라 계산 안 함' : pct(exposure.grossPct)}{hasInverse ? ` · 순 ${pct(exposure.netPct)}` : ''}
          </p>
          <p class="text-zinc-400 tabular-nums">투자한 금액 {pct(exposure.investedPct)}</p>
        </div>
      {/if}
      <div>
        <p class="text-zinc-400">통화 실효 노출</p>
        <p class="text-sm tabular-nums" data-testid="usd-exposure">
          USD {pct(data.currencyExposure.usdEffectivePct)} · KRW {pct(data.currencyExposure.krwEffectivePct)}
        </p>
        <button class="min-h-6 rounded text-zinc-300 underline underline-offset-2 hover:text-zinc-100" onclick={onclassify}>분류 바꿔 보기</button>
      </div>
      <div>
        <p class="text-zinc-400">USD/KRW</p>
        <p class="text-sm tabular-nums">
          {usd(data.fxUsdKrw)}
          <span class="text-zinc-400">({FX_SOURCE[data.quality.fxSource]})</span>
          {#if data.quality.fxEstimated}<span class="rounded bg-amber-500/20 px-1 text-amber-200">추정</span>{/if}
        </p>
      </div>
      <div class="ml-auto text-right text-zinc-400">
        <p>{data.accountMasked} · {new Date(data.asOf).toLocaleString('ko-KR')}</p>
        {#if daily}
          <p data-testid="daily-capture">
            {daily.enabled ? `자동 기록 매일 ${daily.at} (한국 시간)` : '자동 기록 꺼짐'}
            {#if daily.last && daily.last.state !== 'ok'}
              <span class="block text-amber-200">
                {DAILY[daily.last.state]} ({new Date(daily.last.at).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })}, {daily.last
                  .attempts}번 시도): {daily.last.detail}
              </span>
            {/if}
          </p>
        {/if}
        <button class="mt-1 rounded px-2 py-0.5 text-zinc-300 hover:bg-zinc-800 disabled:opacity-50" onclick={() => store.capture()} disabled={store.busy}
          >{store.busy ? '불러오는 중…' : '새로고침'}</button
        >
      </div>
    </div>

    {#if data.quality.notices.length}
      <ul role="status" class="mb-3 list-disc rounded border border-amber-500/40 bg-amber-500/10 py-2 pr-3 pl-6 text-amber-100">
        {#each data.quality.notices as n (n)}<li>{n}</li>{/each}
      </ul>
    {/if}

    <div class="mb-3 flex flex-wrap gap-3">
      {@render track(data.trackA)}
      {@render track(data.trackB)}
    </div>

    {#if exposure?.unknown.length}
      <p role="status" class="mb-3 rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-amber-100">
        레버리지 배수를 모르는 종목이 있어 시장 노출을 계산하지 않았습니다: {exposure.unknown.join(', ')}. 새로고침하면 배수를 다시 받습니다.
      </p>
    {:else if exposure?.leveraged}
      <p class="mb-3 text-zinc-400">
        시장 노출은 레버리지 상품을 배수만큼 센 값입니다. 배수는 하루 변동 기준이라, 오래 보유한 수익률은 배수와 다릅니다.
      </p>
    {/if}

    <Breaches {data} />

    <div class="mb-2 flex gap-1" role="group" aria-label="보유 보기 방식">
      {#each VIEWS as v (v.id)}
        <button
          class="min-h-6 rounded border px-2 {view === v.id ? 'border-zinc-300 bg-zinc-700 text-zinc-100' : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'}"
          aria-pressed={view === v.id}
          onclick={() => (view = v.id)}>{v.label}</button
        >
      {/each}
    </div>

    {#if view === 'underlyings'}
      <Underlyings {store} {data} {onchart} />
    {:else if view === 'change'}
      <Change {store} {data} {onchart} />
    {:else if view === 'trend'}
      <Trend {store} {data} />
    {:else}
    <table class="w-full tabular-nums">
      <thead class="text-zinc-400">
        <tr class="border-b border-zinc-800 text-right [&>th]:px-2 [&>th]:py-1 [&>th]:font-normal">
          <th class="text-left">종목</th>
          <th class="text-left">트랙</th>
          <th>수량</th>
          <th>평균가</th>
          <th>현재가</th>
          <th>평가(원)</th>
          <th>손익(원)</th>
          <th>수익률</th>
          <th>비중</th>
        </tr>
      </thead>
      <tbody>
        {#each data.holdings as h (h.market + h.code)}
          <tr class="border-b border-zinc-900 text-right hover:bg-zinc-900 [&>td]:px-2 [&>td]:py-1">
            <td class="text-left">
              <button
                class="min-h-6 rounded text-left text-zinc-100 underline decoration-zinc-600 underline-offset-2 hover:decoration-zinc-100"
                title="차트 열기"
                onclick={() => onchart({ market: h.market, code: h.code, name: h.name })}>{h.name}</button
              >
              {#if h.code !== h.name}<span class="ml-1 text-zinc-400">{h.code}</span>{/if}
              {#if h.leverage !== '1'}
                <span class="ml-1 rounded bg-zinc-700 px-1 whitespace-nowrap text-zinc-100">{h.leverage == null ? '배수 모름' : `${qty(h.leverage)}배`}</span>
              {/if}
            </td>
            <td class="text-left whitespace-nowrap text-zinc-400">{TRACK[h.track]}</td>
            <td>{qty(h.quantity)}</td>
            <td>{native(h.avgPrice, h.currency)}</td>
            <td>{native(h.lastPrice, h.currency)}</td>
            <td>{krw(h.evaluationKrw)}</td>
            <td class={signClass(h.profitLossKrw)}>{krw(h.profitLossKrw, true)}</td>
            <td class={signClass(h.profitLossRatePct)}>{pct(h.profitLossRatePct, true)}</td>
            <td>
              {pct(h.portfolioWeightPct)}
              {#if h.leverage != null && h.leverage !== '1'}<span class="block whitespace-nowrap text-zinc-400">노출 {pct(h.exposurePct)}</span>{/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
    {/if}
  {:else if !store.error}
    <p class="text-zinc-400">불러오는 중…</p>
  {:else}
    <button class="rounded px-2 py-0.5 text-zinc-300 hover:bg-zinc-800" onclick={() => store.open()} disabled={store.busy}>다시 시도</button>
  {/if}
</div>
