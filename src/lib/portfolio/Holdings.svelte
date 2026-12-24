<script lang="ts">
  import { onMount } from 'svelte';
  import type { Portfolio } from '#lib/api/client.ts';
  import { krw, native, pct, qty, signClass, usd } from '#lib/format.ts';
  import type { Security } from '#lib/charts/store.svelte.ts';
  import type { PortfolioStore } from './store.svelte.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import ShareBar from '#lib/ui/ShareBar.svelte';
  import Stat from '#lib/ui/Stat.svelte';
  import Breaches from './Breaches.svelte';
  import Change from './Change.svelte';
  import Ledger from './Ledger.svelte';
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
  // Colour follows the kind of asset, the same in both tracks.
  const PART: Record<AssetClass, string> = {
    kr_equity: 'var(--color-part-1)',
    us_equity: 'var(--color-part-1)',
    kr_listed_global_etf: 'var(--color-part-2)',
    us_etf: 'var(--color-part-2)',
    krw_cash: 'var(--color-part-rest)',
    usd_cash: 'var(--color-part-rest)'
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

  let view = $state<'holdings' | 'underlyings' | 'change' | 'trend' | 'ledger'>('holdings');
  const VIEWS = [
    { id: 'holdings', label: '종목별' },
    { id: 'underlyings', label: '자산별' },
    { id: 'change', label: '변화' },
    { id: 'trend', label: '추이' },
    { id: 'ledger', label: '거래' }
  ] as const;

  // Opening the panel reads the stored snapshot; only 새로고침 asks the broker for a new one.
  onMount(() => store.open());
</script>

{#snippet track(t: Track)}
  <section class="card min-w-64 flex-1 px-4 py-3" data-testid="track-{t.track}">
    <header class="flex items-center justify-between gap-2">
      <h3 class="font-medium">{TRACK[t.track]}</h3>
      <span class="text-xs text-muted-foreground tabular-nums">비중 {pct(t.portfolioWeightPct)}</span>
    </header>
    <div class="mt-1 mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
      <p class="text-lg font-semibold tracking-tight text-foreground">{krw(t.totalKrw)}원</p>
      {#if t.totalUsd != null}<span class="text-xs text-muted-foreground">(${usd(t.totalUsd)})</span>{/if}
      <span class="badge {signClass(t.profitLossKrw)}">{krw(t.profitLossKrw, true)}원 · {pct(t.profitLossRatePct, true)}</span>
    </div>
    <ShareBar parts={t.assetClasses.map((a) => ({ id: a.assetClass, label: ASSET_CLASS[a.assetClass], pct: a.trackWeightPct, color: PART[a.assetClass] }))} />
    <ul class="mt-2.5 space-y-1">
      {#each t.assetClasses as a (a.assetClass)}
        <li class="flex items-center gap-2 tabular-nums">
          <span class="size-2 shrink-0 rounded-[3px]" style:background={PART[a.assetClass]} aria-hidden="true"></span>
          <span class="flex-1 text-muted-foreground">{ASSET_CLASS[a.assetClass]}</span>
          <span>{krw(a.valueKrw)}</span>
          <span class="w-14 text-right text-muted-foreground">{pct(a.trackWeightPct)}</span>
        </li>
      {/each}
    </ul>
  </section>
{/snippet}

<div class="@container h-full overflow-auto p-3 text-[13px] text-foreground/85">
  {#if store.error}
    <p role="alert" class="mb-2 text-danger">포트폴리오를 읽지 못했습니다: {store.error}</p>
  {/if}

  {#if data}
    <div class="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <p>{data.accountMasked} · {new Date(data.asOf).toLocaleString('ko-KR')}</p>
      {#if daily}
        <p data-testid="daily-capture">
          {daily.enabled ? `자동 기록 매일 ${daily.at} (한국 시간)` : '자동 기록 꺼짐'}
          {#if daily.last && daily.last.state !== 'ok'}
            <span class="block text-warn">
              {DAILY[daily.last.state]} ({new Date(daily.last.at).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })}, {daily.last
                .attempts}번 시도): {daily.last.detail}
            </span>
          {/if}
        </p>
      {/if}
      <button class="btn btn-outline ml-auto text-[13px]" onclick={() => store.capture()} disabled={store.busy}
        ><Icon name="refresh" size={14} />{store.busy ? '불러오는 중…' : '새로고침'}</button
      >
    </div>

    <div class="mb-3 grid gap-2.5 @lg:grid-cols-2 @2xl:grid-cols-3 @lg:[&>:first-child]:col-span-2 @2xl:[&>:first-child]:col-span-1">
      <Stat label="총평가">
        {#snippet aside()}{#if !data.quality.totalsComplete}<span class="badge text-warn">부분 합계</span>{/if}{/snippet}
        <p class="text-2xl font-semibold tracking-tight whitespace-nowrap text-foreground tabular-nums" data-testid="total-krw">{krw(data.totalKrw)}원</p>
        <p class="tabular-nums">
          <span class="sr-only">손익</span>
          <span class="badge {signClass(data.profitLossKrw)}">{krw(data.profitLossKrw, true)}원 · {pct(data.profitLossRatePct, true)}</span>
        </p>
        {#if data.dailyProfitLossKrw != null}
          <p class="text-xs text-muted-foreground tabular-nums" data-testid="daily-profit">
            일간 <span class={signClass(data.dailyProfitLossKrw)}>{krw(data.dailyProfitLossKrw, true)}원 · {pct(data.dailyProfitLossRatePct, true)}</span>
          </p>
        {/if}
        {#if data.profitLossAfterCostKrw != null}
          <p class="text-xs text-muted-foreground tabular-nums">지금 다 팔면 비용을 빼고 {krw(data.profitLossAfterCostKrw, true)}원</p>
        {/if}
      </Stat>
      {#if exposure}
        <Stat label="시장 노출{exposure.leveraged ? ' (배수 반영)' : ''}">
          <p class="{exposure.grossPct == null ? 'text-sm' : 'text-lg'} font-semibold tracking-tight text-foreground tabular-nums" data-testid="market-exposure">
            {exposure.grossPct == null ? '배수를 몰라 계산 안 함' : pct(exposure.grossPct)}{hasInverse ? ` · 순 ${pct(exposure.netPct)}` : ''}
          </p>
          <p class="mt-auto text-xs text-muted-foreground tabular-nums">투자한 금액 {pct(exposure.investedPct)}</p>
        </Stat>
      {/if}
      <Stat label="통화 실효 노출">
        {#snippet aside()}<button class="link text-xs text-foreground/85" onclick={onclassify}>분류 바꿔 보기</button>{/snippet}
        <p class="text-foreground tabular-nums" data-testid="usd-exposure">
          USD {pct(data.currencyExposure.usdEffectivePct)} · KRW {pct(data.currencyExposure.krwEffectivePct)}
        </p>
        <div class="py-0.5">
          <ShareBar
            parts={[
              { id: 'usd', label: 'USD', pct: data.currencyExposure.usdEffectivePct, color: 'var(--color-primary)' },
              { id: 'krw', label: 'KRW', pct: data.currencyExposure.krwEffectivePct, color: 'var(--color-part-rest)' }
            ]}
          />
        </div>
        <p class="mt-auto flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
          USD/KRW <span class="text-foreground/85">{usd(data.fxUsdKrw)}</span> ({FX_SOURCE[data.quality.fxSource]})
          {#if data.quality.fxEstimated}<span class="badge text-warn">추정</span>{/if}
        </p>
      </Stat>
    </div>

    {#if data.quality.notices.length}
      <ul role="status" class="notice mb-3 list-disc pl-7">
        {#each data.quality.notices as n (n)}<li>{n}</li>{/each}
      </ul>
    {/if}

    <div class="mb-3 flex flex-wrap gap-2.5">
      {@render track(data.trackA)}
      {@render track(data.trackB)}
    </div>

    {#if exposure?.unknown.length}
      <p role="status" class="notice mb-3">
        레버리지 배수를 모르는 종목이 있어 시장 노출을 계산하지 않았습니다: {exposure.unknown.join(', ')}. 새로고침하면 배수를 다시 받습니다.
      </p>
    {:else if exposure?.leveraged}
      <p class="mb-3 text-xs text-muted-foreground">
        시장 노출은 레버리지 상품을 배수만큼 센 값입니다. 배수는 하루 변동 기준이라, 오래 보유한 수익률은 배수와 다릅니다.
      </p>
    {/if}

    <Breaches {data} />

    <div class="mb-2.5"><Segmented label="보유 보기 방식" options={VIEWS} bind:value={view} /></div>

    {#if view === 'underlyings'}
      <Underlyings {store} {data} {onchart} />
    {:else if view === 'change'}
      <Change {store} {data} {onchart} />
    {:else if view === 'trend'}
      <Trend {store} {data} />
    {:else if view === 'ledger'}
      <Ledger {store} {data} />
    {:else}
    <div class="card overflow-x-auto">
    <table class="grid-table">
      <thead class="text-muted-foreground">
        <tr class="text-right">
          <th class="text-left">종목</th>
          <th class="text-left">트랙</th>
          <th>수량</th>
          <th>평균가</th>
          <th>현재가</th>
          <th>평가(원)</th>
          <th>손익(원)</th>
          <th>수익률</th>
          <th>일간</th>
          <th>비중</th>
        </tr>
      </thead>
      <tbody>
        {#each data.holdings as h (h.market + h.code)}
          <tr class="text-right">
            <td class="text-left whitespace-nowrap">
              <button
                class="link"
                title="차트 열기"
                onclick={() => onchart({ market: h.market, code: h.code, name: h.name })}>{h.name}</button
              >
              {#if h.code !== h.name}<span class="ml-1 text-muted-foreground">{h.code}</span>{/if}
              {#if h.leverage !== '1'}
                <span class="ml-1 badge text-foreground">{h.leverage == null ? '배수 모름' : `${qty(h.leverage)}배`}</span>
              {/if}
            </td>
            <td class="text-left whitespace-nowrap text-muted-foreground">{TRACK[h.track]}</td>
            <td>{qty(h.quantity)}</td>
            <td>{native(h.avgPrice, h.currency)}</td>
            <td>{native(h.lastPrice, h.currency)}</td>
            <td>{krw(h.evaluationKrw)}</td>
            <td class={signClass(h.profitLossKrw)}>{krw(h.profitLossKrw, true)}</td>
            <td class={signClass(h.profitLossRatePct)}>{pct(h.profitLossRatePct, true)}</td>
            <td class={signClass(h.dailyProfitLossRatePct)}>{pct(h.dailyProfitLossRatePct, true)}</td>
            <td>
              {pct(h.portfolioWeightPct)}
              {#if h.leverage != null && h.leverage !== '1'}<span class="block whitespace-nowrap text-muted-foreground">노출 {pct(h.exposurePct)}</span>{/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
    </div>
    {/if}
  {:else if !store.error}
    <p class="text-muted-foreground">불러오는 중…</p>
  {:else}
    <button class="btn btn-outline" onclick={() => store.open()} disabled={store.busy}>다시 시도</button>
  {/if}
</div>
