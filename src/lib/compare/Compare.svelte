<script lang="ts">
  import { onMount } from 'svelte';
  import { createChart, LineSeries, LineStyle, type IChartApi, type ISeriesApi } from 'lightweight-charts';
  import { COLORS, DASHES, frame, textOn } from '#lib/charts/colors.ts';
  import type { Security } from '#lib/charts/store.svelte.ts';
  import { native, pct, signClass, UNIT } from '#lib/format.ts';
  import type { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import { theme } from '#lib/theme.svelte.ts';
  import { keepFocus } from '#lib/ui/focus.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import { sameSecurity, type WatchlistStore } from '#lib/watchlist/store.svelte.ts';
  import Picker from './Picker.svelte';
  import { MAX, type CompareStore, type Picked, type Span } from './store.svelte.ts';

  let { store, portfolio, lists, onchart }: { store: CompareStore; portfolio: PortfolioStore; lists: WatchlistStore; onchart: (s: Security) => void } = $props();

  const RANGES: { id: Span; label: string }[] = [
    { id: '3m', label: '3개월' },
    { id: '6m', label: '6개월' },
    { id: '1y', label: '1년' },
    { id: 'all', label: '전체' },
    { id: 'custom', label: '직접' }
  ];

  let host: HTMLDivElement;
  let picker: Picker;
  let chart: IChartApi | undefined;
  let lines: ISeriesApi<'Line'>[] = [];
  let ready = $state(false);
  let hovered = $state<number | null>(null);

  const data = $derived(store.data);
  const colors = $derived(COLORS[theme.now]);
  type Row = { picked: Picked; item: NonNullable<typeof data>['items'][number] };
  const rows = $derived(
    store.choice.items.flatMap((picked): Row[] => {
      const item = data?.items.find((i) => sameSecurity(i, picked));
      return item ? [{ picked, item }] : [];
    })
  );
  let rising = $state(false);
  const screened = $derived(rows.filter(({ item }) => item.factors && (!rising || (+item.factors.momentum20 > 0 && +item.factors.momentum60 > 0)))
    .sort((a,b) => +b.item.factors!.momentum60 - +a.item.factors!.momentum60));
  const last = $derived((data?.dates.length ?? 0) - 1);
  const index = $derived(Math.min(hovered ?? Infinity, last));

  /** On a day this one did not trade, its last value before; `before` says so. */
  function valueAt(values: (string | null)[], at: number) {
    let i = at;
    while (i > 0 && values[i] == null) i--;
    return { value: values[i], before: i !== at };
  }

  // The shared range is only as long as the shortest data, so say whose that is.
  const shortest = $derived(rows.length > 1 && data ? rows.find((r) => r.item.firstDate === data.from && rows.some((o) => o.item.firstDate < data.from)) : undefined);
  const wanted = $derived(store.choice.span === 'all' || (store.choice.span === 'custom' && !store.choice.from));
  const DAY = 86_400_000;
  // A few days apart is only holidays and time zones.
  const stale = $derived(data && rows.find((r) => r.item.lastDate === data.to && rows.some((o) => Date.parse(o.item.lastDate) - Date.parse(data.to) > 4 * DAY)));

  onMount(() => {
    chart = createChart(host, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, attributionLogo: true },
      crosshair: { mode: 0 },
      // What is drawn is what is measured; another range is chosen above.
      handleScroll: false,
      handleScale: false,
      localization: { locale: 'ko-KR', dateFormat: 'yyyy-MM-dd' }
    });
    chart.subscribeCrosshairMove((e) => {
      const i = e.logical;
      hovered = i != null && i >= 0 && i <= last ? i : null;
    });
    // Behind another tab the chart has no width to fit to.
    const onScreen = new ResizeObserver(() => requestAnimationFrame(fit));
    onScreen.observe(host);
    ready = true;
    return () => {
      onScreen.disconnect();
      chart?.remove();
      chart = undefined;
    };
  });

  /** Shows every day, with room on the right so the names do not cover the latest ones. */
  function fit() {
    const [width, days] = [host?.clientWidth ? (chart?.timeScale().width() ?? 0) : 0, data?.dates.length ?? 0];
    const names = 125;
    if (width > names * 2 && days) chart!.timeScale().setVisibleLogicalRange({ from: 0, to: days - 1 + (days * names) / (width - names) });
  }

  const short = (name: string) => (name.length > 16 ? name.slice(0, 15) + '…' : name);

  // Numbers here only place pixels; the text comes from the backend's strings.
  $effect(() => {
    if (!ready) return;
    chart!.applyOptions(frame(theme.now));
    for (const l of lines) chart!.removeSeries(l);
    hovered = null;
    const dates = data?.dates ?? [];
    lines = rows.map(({ picked, item }) => {
      const color = colors.lines[picked.color]!;
      const line = chart!.addSeries(LineSeries, {
        color,
        lineStyle: DASHES[picked.color % DASHES.length]!.style,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        priceFormat: { type: 'custom', minMove: 0.01, formatter: (p: number) => pct(String(p), true) }
      });
      const points = item.values.flatMap((v, i) => (v == null ? [] : [{ time: dates[i]!, value: +v }]));
      line.setData(points);
      if (points.length) line.createPriceLine({ price: points.at(-1)!.value, color, lineVisible: false, title: short(picked.name), axisLabelTextColor: textOn(color) });
      return line;
    });
    lines[0]?.createPriceLine({ price: 0, color: colors.volume, lineWidth: 1, lineStyle: LineStyle.Solid, axisLabelVisible: false, title: '' });
    fit();
  });

  function dates(change: { from?: string; to?: string }) {
    store.set({ span: 'custom', from: store.choice.span === 'custom' ? store.choice.from : (data?.from ?? ''), to: store.choice.span === 'custom' ? store.choice.to : (data?.to ?? ''), ...change });
  }
  function choose(span: Span) {
    if (span === 'custom') dates({});
    else store.set({ span });
  }

  /** The focus goes to the next one's button, or to where another is added. */
  const take = (s: Picked, i: number) =>
    keepFocus(host.parentElement!, store.remove(s), `tr:nth-child(${i + 1}) [data-remove]`, 'tr:last-child [data-remove]', '[data-add]');

  function step(e: KeyboardEvent) {
    const to = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: last }[e.key];
    if (to === undefined || last < 0 || !rows[0]) return;
    e.preventDefault();
    const i = Math.max(0, Math.min(last, to));
    chart!.setCrosshairPosition(+(valueAt(rows[0].item.values, i).value ?? 0), data!.dates[i]!, lines[0]!);
    hovered = i;
  }
  function leave() {
    chart?.clearCrosshairPosition();
    hovered = null;
  }
</script>

{#snippet sample(color: number)}
  <svg class="shrink-0" width="18" height="8" aria-hidden="true"><line x1="0" y1="4" x2="18" y2="4" stroke={colors.lines[color]} stroke-width="2" stroke-dasharray={DASHES[color % DASHES.length]!.dash} /></svg>
{/snippet}

<div class="@container h-full overflow-auto p-3 text-[13px] text-foreground/85">
  <div class="flex min-h-full flex-col">
    <div class="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2" role="toolbar" aria-label="비교 도구">
      <Segmented label="비교 기간" options={RANGES} bind:value={() => store.choice.span, choose} />
      <span class="flex items-center gap-1.5 text-xs text-muted-foreground">
        <input type="date" class="field" aria-label="비교 시작일" value={store.choice.span === 'custom' ? store.choice.from : (data?.from ?? '')} onchange={(e) => dates({ from: e.currentTarget.value })} />
        ~
        <input type="date" class="field" aria-label="비교 끝일" value={store.choice.span === 'custom' ? store.choice.to : (data?.to ?? '')} onchange={(e) => dates({ to: e.currentTarget.value })} />
      </span>
      <span class="ml-auto flex gap-1.5">
        {#if store.choice.items.length}<button class="btn btn-outline" onclick={() => store.load(true)} disabled={store.busy}><Icon name="refresh" size={14} />{store.busy ? '받는 중…' : '시세 새로 받기'}</button>{/if}
        <button class="btn btn-primary" data-add onclick={() => picker.open()}>종목 추가</button>
      </span>
    </div>
    <Picker bind:this={picker} {store} {portfolio} {lists} />

    {#if store.error}
      <div role="alert" class="mb-2 text-danger">비교하지 못했습니다: {store.error}</div>
    {/if}
    {#if store.left}
      <p role="alert" class="mb-2 text-warn">한 번에 {MAX}종목까지라 {store.left} 종목은 넣지 못했습니다. 하나를 빼고 다시 넣으세요.</p>
    {/if}
    <!-- Without numbers there is no table to remove one from. -->
    {#if store.choice.items.length && !rows.length}
      <ul class="mb-2 flex flex-wrap gap-1.5" aria-label="고른 종목">
        {#each store.choice.items as s (s.market + s.code)}
          <li class="flex items-center rounded-lg border border-border pl-2.5">{s.name}<button class="btn px-1.5" aria-label="{s.name} 비교에서 빼기" onclick={() => store.remove(s)}><Icon name="close" size={12} /></button></li>
        {/each}
      </ul>
    {/if}

    {#if data && rows.length}
      <p class="mb-1 text-xs text-muted-foreground" data-testid="compare-range">
        <span class="text-foreground tabular-nums">{data.from} ~ {data.to}</span>
        {rows.length > 1 ? '· 모든 종목이 거래한 첫날과 마지막 날' : '· 종목을 더하면 같은 날부터 견줍니다'}
      </p>
      {#if shortest && !wanted && data.from > (store.choice.span === 'custom' ? store.choice.from : '')}
        <p class="mb-1 text-xs text-warn">{shortest.picked.name} 자료가 {shortest.item.firstDate}부터 있어 모두 그날부터 견줍니다.</p>
      {/if}
      {#if stale}
        <p class="mb-1 text-xs text-warn">{stale.picked.name} 자료가 {stale.item.lastDate}까지만 있습니다. ‘시세 새로 받기’를 누르면 최근까지 견줍니다.</p>
      {/if}
      <dl class="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums" data-testid="compare-values">
        <dt class="sr-only">날짜</dt>
        <dd class="text-foreground">{data.dates[index]}</dd>
        {#each rows as { picked, item } (picked.market + picked.code)}
          {const at = $derived(valueAt(item.values, index))}
          <div class="flex items-center gap-1.5">
            <dt class="flex items-center gap-1.5 text-muted-foreground">{@render sample(picked.color)}{short(picked.name)}</dt>
            <dd class="text-foreground">{pct(at.value, true)}{#if at.before}<span class="text-muted-foreground"> (직전 거래일)</span>{/if}</dd>
          </div>
        {/each}
      </dl>
    {/if}

    <!-- Always mounted: the chart is created once. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      bind:this={host}
      class="my-2 min-h-60 flex-1 basis-60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring {rows.length ? '' : 'hidden'}"
      role="group"
      aria-label="수익률 비교 차트. 왼쪽 · 오른쪽 화살표로 날짜를 옮깁니다."
      tabindex={rows.length ? 0 : -1}
      onkeydown={step}
      onblur={leave}
      data-testid="compare-chart"
    ></div>

    {#if rows.length}
      <div class="card scroll-x shrink-0">
        <table class="grid-table text-right" aria-label="비교 결과">
          <thead>
            <tr class="border-b border-border">
              <th class="text-left">종목</th>
              <th>수익률</th>
              <th>종가</th>
              <th title="기간 안의 이전 최고 종가에서 가장 크게 내려온 비율">최대 낙폭</th>
              <th title="하루 로그수익률의 표준편차를 1년(252일)으로 환산한 값">변동성(연)</th>
              <th><span class="sr-only">빼기</span></th>
            </tr>
          </thead>
          <tbody>
            {#each rows as { picked, item }, i (picked.market + picked.code)}
              <tr class="border-b border-border last:border-b-0">
                <td class="text-left">
                  <span class="flex items-center gap-2">{@render sample(picked.color)}<span><button class="link" title="차트 열기" onclick={() => onchart({ market: picked.market, code: picked.code, name: picked.name })}>{picked.name}</button>
                    <span class="ml-1 inline-block text-xs text-muted-foreground @max-3xl:ml-0 @max-3xl:block">{picked.code}</span></span></span>
                </td>
                <td class="font-medium {signClass(item.returnPct)}">{pct(item.returnPct, true)}</td>
                <td class="whitespace-nowrap">{native(item.startClose, item.currency)} → {native(item.endClose, item.currency)}<span class="block text-xs text-muted-foreground">{UNIT[item.currency]}</span></td>
                <td>{pct(item.maxDrawdownPct)}{#if item.peakDate}<span class="block text-xs text-muted-foreground"><span class="whitespace-nowrap">{item.peakDate} →</span> <span class="whitespace-nowrap">{item.troughDate}</span></span>{/if}</td>
                <td>{#if item.volatilityPct == null}<span class="text-xs text-muted-foreground">20거래일 미만</span>{:else}{pct(item.volatilityPct)}{/if}</td>
                <td><button class="btn px-1.5" aria-label="{picked.name} 비교에서 빼기" title="빼기" data-remove onclick={() => take(picked, i)}><Icon name="close" size={14} /></button></td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <details class="card mt-2 shrink-0 px-3 py-2">
        <summary class="cursor-pointer">모멘텀 · 위험 · 최소분산 비중</summary>
        {#if rows[0]?.item.factors}
          <label class="my-2 flex items-center gap-2"><input type="checkbox" bind:checked={rising} />20일과 60일 모두 상승한 종목만 보기</label>
          <div class="scroll-x">
            <table class="grid-table text-right tabular-nums" aria-label="팩터 분석">
              <thead><tr><th class="text-left">종목</th><th>20일</th><th>60일 ↓</th><th>연 변동성</th><th>최대 낙폭</th><th>최소분산</th></tr></thead>
              <tbody>
                {#each screened as { picked, item } (picked.market + picked.code)}
                  {const f = $derived(item.factors!)}
                  <tr><td class="text-left">{picked.name}</td><td class={signClass(f.momentum20)}>{pct(f.momentum20, true)}</td><td class={signClass(f.momentum60)}>{pct(f.momentum60, true)}</td><td>{pct(f.volatility)}</td><td>{pct(f.drawdown)}</td><td>{f.weight == null ? '—' : pct(f.weight)}</td></tr>
                {:else}<tr><td colspan="6" class="text-center">조건에 맞는 종목이 없습니다.</td></tr>{/each}
              </tbody>
            </table>
          </div>
          <p class="mt-2 text-xs text-muted-foreground">최근 60개 공통 거래일 기준입니다. 비중은 같은 통화의 전체 비교 종목으로 계산하며 필터로 바뀌지 않습니다. 자료가 부족하면 표시하지 않습니다.</p>
        {:else}<p class="mt-2 text-muted-foreground">공통 종가가 61개 이상인 기간을 선택하세요.</p>{/if}
      </details>
      <footer class="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>종가의 가격 변화만 잽니다. 배당은 더하지 않았고, 각 종목의 통화 기준이라 환율 변화도 빠져 있습니다.</span>
        <!-- Licence notice; keep it visible (docs/research/stack-versions.md). -->
        <a class="hover:text-foreground/85" href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView Lightweight Charts™, Copyright (с) 2025 TradingView, Inc.</a>
      </footer>
    {:else if store.busy}
      <p class="flex flex-1 items-center justify-center text-sm text-muted-foreground" role="status">일봉을 불러오는 중…</p>
    {:else if !store.choice.items.length}
      <div class="flex flex-1 flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
        <p>종목을 고르면 같은 날을 0%로 두고 수익률을 견줍니다.</p>
        <button class="btn btn-outline" onclick={() => picker.open()}>종목 고르기</button>
      </div>
    {/if}
  </div>
</div>
