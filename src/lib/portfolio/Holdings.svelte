<script lang="ts">
  import { onMount } from 'svelte';
  import type { Portfolio } from '#lib/api/client.ts';
  import { krw, money, native, pct, qty, signClass, usd, when } from '#lib/format.ts';
  import type { Security } from '#lib/charts/store.svelte.ts';
  import { HOLDINGS_VIEWS, type PortfolioStore } from './store.svelte.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import ShareBar from '#lib/ui/ShareBar.svelte';
  import Stat from '#lib/ui/Stat.svelte';
  import AccountError from './AccountError.svelte';
  import Breaches from './Breaches.svelte';
  import Change from './Change.svelte';
  import Risk from './Risk.svelte';
  import Returns from './Returns.svelte';
  import Targets from './Targets.svelte';
  import Trend from './Trend.svelte';
  import Underlyings from './Underlyings.svelte';

  type Track = Portfolio['trackA'];
  type AssetClass = Track['assetClasses'][number]['assetClass'];

  // Exhaustive Records: a new enum value in the contract fails svelte-check here.
  const TRACK: Record<Track['track'], string> = { krw_track: '국내 트랙', usd_direct_track: '미국 트랙' };
  const ASSET_CLASS: Record<AssetClass, string> = {
    kr_equity: '국내 주식',
    kr_listed_global_etf: '국내 상장 해외 ETF',
    kr_bond_etf: '국내 상장 채권 ETF',
    us_bond_etf: '미국 상장 채권 ETF',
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
    kr_bond_etf: 'var(--color-part-3)',
    us_bond_etf: 'var(--color-part-3)',
    krw_cash: 'var(--color-part-rest)',
    usd_cash: 'var(--color-part-rest)'
  };
  const FX_SOURCE: Record<Portfolio['quality']['fxSource'], string> = {
    fetched: '조회',
    config_fallback: '기본 환율',
    unknown: '출처 모름'
  };

  let { store, onclassify, onchart }: { store: PortfolioStore; onclassify: () => void; onchart: (s: Security) => void } = $props();
  const data = $derived(store.data);
  const daily = $derived(store.daily);
  const DAILY = { incomplete: '자동 기록에 빠진 자료가 있습니다', failed: '자동 기록 실패' } as const;
  const exposure = $derived(data?.marketExposure);
  // Compared as strings of the backend's own rounding: they differ only with an inverse fund.
  const hasInverse = $derived(!!exposure && exposure.netPct !== exposure.grossPct);

  const view = $derived(store.holdingsView);

  type Row = Portfolio['holdings'][number];
  type Column = { id: string; label: string; of: (h: Row) => string; left?: boolean; on?: string };
  // A narrow panel drops columns; what they hold moves under a neighbour, except the track.
  const [WIDE, MID] = ['hidden @3xl:table-cell', 'hidden @lg:table-cell'];
  const COLUMNS: Column[] = [
    { id: 'name', label: '종목', of: (h) => h.name, left: true },
    { id: 'track', label: '트랙', of: (h) => TRACK[h.track], left: true, on: WIDE },
    { id: 'quantity', label: '수량', of: (h) => h.quantity, on: MID },
    { id: 'avg', label: '평균가', of: (h) => h.avgPrice, on: WIDE },
    { id: 'last', label: '현재가', of: (h) => h.lastPrice, on: MID },
    { id: 'value', label: '평가(원)', of: (h) => h.evaluationKrw },
    { id: 'pl', label: '손익(원)', of: (h) => h.profitLossKrw },
    { id: 'rate', label: '수익률', of: (h) => h.profitLossRatePct ?? '', on: WIDE },
    { id: 'daily', label: '일간', of: (h) => h.dailyProfitLossRatePct ?? '', on: WIDE },
    { id: 'weight', label: '비중', of: (h) => h.portfolioWeightPct ?? '' }
  ];
  // Prices and quantities of two currencies do not compare.
  const SORTABLE = new Set(['name', 'value', 'pl', 'rate', 'daily', 'weight']);
  let sort = $state<{ id: string; up: boolean } | null>(null); // null: as the server sends them, by weight
  const holdings = $derived.by(() => {
    const all = data?.holdings ?? [];
    const column = COLUMNS.find((c) => c.id === sort?.id);
    if (!column || !sort) return all;
    const sign = sort.up ? 1 : -1;
    // Numbers only decide the order; an unknown one stays last either way.
    return all.toSorted((a, b) => {
      const [x, y] = [column.of(a), column.of(b)];
      if (x === '' || y === '') return x === y ? 0 : x === '' ? 1 : -1;
      return sign * (column.left ? x.localeCompare(y, 'ko') : +x - +y);
    });
  });
  function sortBy(c: Column) {
    const first = !!c.left; // names from the top, numbers from the largest
    if (sort?.id !== c.id) sort = { id: c.id, up: first };
    else if (sort.up === first) sort = { id: c.id, up: !first };
    else sort = null;
  }

  // Opening the panel reads the stored snapshot; only the button asks the broker for a new one.
  onMount(() => store.open());
</script>

{#snippet track(t: Track)}
  <section class="card flex min-w-64 flex-1 flex-col px-4 py-3" data-testid="track-{t.track}">
    <header class="flex items-center justify-between gap-2">
      <h3 class="font-semibold text-foreground">{TRACK[t.track]}
        {#if t.totalUsd != null}<span class="ml-1 text-xs font-normal text-muted-foreground tabular-nums">{money(t.totalUsd, 'USD')}</span>{/if}
      </h3>
      <span class="text-xs text-muted-foreground tabular-nums">비중 {pct(t.portfolioWeightPct)}</span>
    </header>
    <div class="mt-1 mb-3 flex flex-1 flex-wrap content-start items-center gap-x-2 gap-y-1 tabular-nums">
      <p class="text-lg font-semibold tracking-tight text-foreground">{krw(t.totalKrw)}원</p>
      <span class="badge {signClass(t.profitLossKrw)}">{krw(t.profitLossKrw, true)}원 · {pct(t.profitLossRatePct, true)}</span>
    </div>
    <ShareBar parts={t.assetClasses.map((a) => ({ id: a.assetClass, label: ASSET_CLASS[a.assetClass], pct: a.trackWeightPct, color: PART[a.assetClass] }))} />
    <ul class="mt-2.5 space-y-1">
      {#each t.assetClasses.filter((a) => !a.assetClass.endsWith('_bond_etf') || a.valueKrw !== '0') as a (a.assetClass)}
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
  <AccountError {store} />

  {#if data}
    <div class="mb-3 flex flex-wrap items-center gap-x-2.5 gap-y-2 text-xs text-muted-foreground">
      <span class="text-[13px]"><Segmented label="보유 보기 방식" options={HOLDINGS_VIEWS} bind:value={store.holdingsView} /></span>
      <p class="tabular-nums">{data.accountMasked} · {when(data.asOf)} 기준</p>
      {#if daily}
        <p data-testid="daily-capture">
          {daily.enabled ? `자동 기록 매일 ${daily.at} (한국 시간)` : '자동 기록 꺼짐'}
          {#if daily.last && daily.last.state !== 'ok'}
            <span class="block text-warn">
              {DAILY[daily.last.state]} ({when(daily.last.at)}, {daily.last
                .attempts}번 시도): {daily.last.detail}
            </span>
          {/if}
        </p>
      {/if}
      <button class="btn btn-outline ml-auto min-h-8 text-xs" title="계좌 새로 받기" onclick={() => store.capture()} disabled={store.busy}
        ><Icon name="refresh" size={14} class={store.busy ? 'motion-safe:animate-spin' : ''} /><span class="@max-md:sr-only">{store.busy ? '받는 중…' : '계좌 새로 받기'}</span></button
      >
    </div>

    <!-- Stacked, these push another view off a small screen; the total stays, with what it leaves out. -->
    <div class="mb-3 grid gap-2.5 {view === 'holdings' ? '' : '@max-xl:[&>:not(:first-child)]:hidden'} @lg:grid-cols-2 @xl:grid-cols-[1.2fr_0.8fr_1.1fr] @5xl:grid-cols-3 @lg:[&>:first-child]:col-span-2 @xl:[&>:first-child]:col-span-1">
      <Stat label="총자산">
        {#snippet aside()}{#if !data.quality.totalsComplete}<span class="badge text-warn">부분 합계</span>{/if}{/snippet}
        <p class="text-2xl font-semibold tracking-tight whitespace-nowrap text-foreground tabular-nums" data-testid="total-krw">{krw(data.totalKrw)}원</p>
        {#if data.hidden.holdings.length}
          <p class="flex items-center gap-1 text-xs text-muted-foreground tabular-nums" data-testid="hidden-note"><Icon name="hidden" size={13} />숨긴 종목 {data.hidden.holdings.length}개 {krw(data.hidden.totalKrw)}원 제외</p>
        {/if}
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
          <p class="text-xs text-muted-foreground tabular-nums">매도 비용 차감 후 손익 {krw(data.profitLossAfterCostKrw, true)}원</p>
        {/if}
      </Stat>
      {#if exposure}
        <Stat label="시장 노출{exposure.leveraged ? ' (배수 반영)' : ''}">
          <p class="{exposure.grossPct == null ? 'text-sm' : 'text-2xl'} font-semibold tracking-tight text-foreground tabular-nums" data-testid="market-exposure">
            {exposure.grossPct == null ? '배수를 몰라 계산 안 함' : pct(exposure.grossPct)}{hasInverse ? ` · 순 ${pct(exposure.netPct)}` : ''}
          </p>
          <div class="mt-auto">
            <p class="mb-1.5 flex justify-between text-xs text-muted-foreground tabular-nums">투자 비중 <span class="text-foreground">{pct(exposure.investedPct)}</span></p>
            <div aria-hidden="true" class="h-2 overflow-hidden rounded-full bg-muted">
              <div class="h-full rounded-full bg-accent" style:width="{exposure.investedPct}%"></div>
            </div>
          </div>
        </Stat>
      {/if}
      <Stat label="통화 노출">
        {#snippet aside()}<button class="link text-xs text-accent no-underline hover:underline" onclick={onclassify}>분류 바꿔 보기</button>{/snippet}
        <p class="py-1 text-sm font-semibold text-foreground tabular-nums" data-testid="usd-exposure">
          달러 {pct(data.currencyExposure.usdEffectivePct)} · 원화 {pct(data.currencyExposure.krwEffectivePct)}
        </p>
        <div class="py-0.5">
          <ShareBar
            parts={[
              { id: 'usd', label: '달러', pct: data.currencyExposure.usdEffectivePct, color: 'var(--color-primary)' },
              { id: 'krw', label: '원화', pct: data.currencyExposure.krwEffectivePct, color: 'var(--color-part-rest)' }
            ]}
          />
        </div>
        <p class="text-xs text-muted-foreground">원화로 샀어도 달러에 따라 움직이는 자산은 달러로 셉니다.</p>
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

    {#if view === 'holdings'}
      <div class="mb-3 flex flex-wrap gap-2.5">
        {@render track(data.trackA)}
        {@render track(data.trackB)}
      </div>
    {/if}

    {#if exposure?.unknown.length}
      <p role="status" class="notice mb-3">
        레버리지 배수를 모르는 종목이 있어 시장 노출을 계산하지 않았습니다: {exposure.unknown.join(', ')}. 계좌를 새로 받으면 배수를 다시 받습니다.
      </p>
    {:else if exposure?.leveraged}
      <p class="mb-3 text-xs text-muted-foreground">
        시장 노출은 레버리지 상품을 배수만큼 센 값입니다. 배수는 하루 변동 기준이라, 오래 보유한 수익률은 배수와 다릅니다.
      </p>
    {/if}

    <Breaches {data} />

    {#if view === 'underlyings'}
      <Underlyings {store} {data} {onchart} />
    {:else if view === 'targets'}
      <Targets {store} {data} />
    {:else if view === 'returns'}
      <Returns {store} {data} />
    {:else if view === 'change'}
      <Change {store} {data} {onchart} />
    {:else if view === 'trend'}
      <Risk {store} {data} />
      <Trend {store} {data} />
    {:else}
    <div class="card scroll-x">
    <table class="grid-table @max-lg:[&_:is(td,th)]:px-1 @max-lg:[&_:is(td,th):first-child]:pl-3 @max-lg:[&_:is(td,th):last-child]:pr-3">
      <thead class="text-muted-foreground">
        <tr class="text-right">
          {#each COLUMNS as c (c.id)}
            <th class="{c.left ? 'text-left' : ''} {c.on ?? ''}" aria-sort={sort?.id === c.id ? (sort.up ? 'ascending' : 'descending') : undefined}>
              {#if SORTABLE.has(c.id)}
                <button class="group relative min-h-6 rounded hover:text-foreground {sort?.id === c.id ? 'text-accent' : ''}" onclick={() => sortBy(c)}
                  >{c.label}<span class="absolute top-1/2 -translate-y-1/2 {c.left ? 'left-full ml-0.5' : 'right-full mr-0.5'}" aria-hidden="true">{#if sort?.id === c.id}<Icon name={sort.up ? 'up' : 'down'} size={12} />{:else}<Icon name={c.left ? 'up' : 'down'} size={12} class="opacity-0 group-hover:opacity-70 group-focus-visible:opacity-70" />{/if}</span></button
                >
              {:else}{c.label}{/if}
            </th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each holdings as h (h.market + h.code)}
          <tr class="text-right">
            <td class="text-left">
              <button
                class="link block font-medium"
                title="차트 열기"
                onclick={() => onchart({ market: h.market, code: h.code, name: h.name })}>{h.name}</button
              >
              <span class="text-xs text-muted-foreground">{h.code === h.name ? '' : h.code}<span class="@lg:hidden">{h.code === h.name ? '' : ' · '}{qty(h.quantity)}주</span></span>
              {#if h.leverage !== '1'}
                <span class="ml-1 badge text-foreground">{h.leverage == null ? '배수 모름' : `${qty(h.leverage)}배`}</span>
              {/if}
              <span class="block text-xs text-muted-foreground @lg:hidden"
                ><span class="whitespace-nowrap">{native(h.lastPrice, h.currency)} ·</span> <span class="whitespace-nowrap">평균 {native(h.avgPrice, h.currency)}</span></span
              >
            </td>
            <td class="hidden text-left whitespace-nowrap text-muted-foreground @3xl:table-cell">{TRACK[h.track]}</td>
            <td class={MID}>{qty(h.quantity)}</td>
            <td class="hidden @3xl:table-cell">{native(h.avgPrice, h.currency)}</td>
            <td class={MID}>{native(h.lastPrice, h.currency)}<span class="block text-xs text-muted-foreground @3xl:hidden">평균 {native(h.avgPrice, h.currency)}</span></td>
            <td>{krw(h.evaluationKrw)}{#if h.dailyProfitLossRatePct != null}<span class="block text-xs whitespace-nowrap @3xl:hidden {signClass(h.dailyProfitLossRatePct)}">일간 {pct(h.dailyProfitLossRatePct, true)}</span>{/if}</td>
            <td class={signClass(h.profitLossKrw)}>{krw(h.profitLossKrw, true)}<span class="block text-xs @3xl:hidden">{pct(h.profitLossRatePct, true)}</span></td>
            <td class="hidden @3xl:table-cell {signClass(h.profitLossRatePct)}">{pct(h.profitLossRatePct, true)}</td>
            <td class="hidden @3xl:table-cell {signClass(h.dailyProfitLossRatePct)}">{pct(h.dailyProfitLossRatePct, true)}</td>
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
  {/if}
</div>
