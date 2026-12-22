<script lang="ts">
  import { onMount } from 'svelte';
  import {
    CandlestickSeries,
    createChart,
    HistogramSeries,
    LineSeries,
    LineStyle,
    type IChartApi,
    type ISeriesApi
  } from 'lightweight-charts';
  import type { Chart } from '#lib/api/client.ts';
  import { native, qty } from '#lib/format.ts';
  import type { ChartStore } from './store.svelte.ts';

  let { store, onpick }: { store: ChartStore; onpick: () => void } = $props();

  // Direction and lines never rest on colour alone: rising candles are hollow,
  // and each average has its own dash.
  const UP = '#f87171';
  const DOWN = '#60a5fa';
  const LINES = [
    { color: '#fbbf24', style: LineStyle.Solid, dash: '' },
    { color: '#34d399', style: LineStyle.Dashed, dash: '6 4' },
    { color: '#c4b5fd', style: LineStyle.Dotted, dash: '2 2' }
  ];
  const PROVIDER: Record<string, string> = { toss: '토스증권', kis: '한국투자증권', mock: '모의 자료' };
  const VISIBLE_BARS = 130; // about six months

  let host: HTMLDivElement;
  let chart: IChartApi | undefined;
  let candles: ISeriesApi<'Candlestick'>;
  let volume: ISeriesApi<'Histogram'>;
  let averages: ISeriesApi<'Line'>[];
  let ready = $state(false);
  let hovered = $state<number | null>(null);
  // The chart opens under a mouse that just clicked a name. Until it really
  // moves, that is not a wish to read some past day.
  let moved = false;
  // Behind another tab the chart has no width, and a range set then is lost.
  let rangeDue = false;

  const data = $derived(store.data);
  const index = $derived(data ? Math.min(hovered ?? Infinity, data.bars.length - 1) : -1);
  const bar = $derived(data?.bars[index]);
  // An unfinished bar has no average yet; show the previous day's and say so.
  const averageAt = $derived(bar && !bar.finished ? index - 1 : index);
  const price = (v: string | null | undefined) => native(v, data?.currency ?? 'KRW');

  onMount(() => {
    chart = createChart(host, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, textColor: '#a1a1aa', attributionLogo: true, panes: { separatorColor: '#3f3f46' } },
      grid: { vertLines: { color: '#27272a' }, horzLines: { color: '#27272a' } },
      rightPriceScale: { borderColor: '#3f3f46' },
      timeScale: { borderColor: '#3f3f46' },
      crosshair: { mode: 0 },
      localization: { locale: 'ko-KR', dateFormat: 'yyyy-MM-dd' }
    });
    candles = chart.addSeries(CandlestickSeries, {
      upColor: 'transparent',
      borderUpColor: UP,
      wickUpColor: UP,
      downColor: DOWN,
      borderDownColor: DOWN,
      wickDownColor: DOWN
    });
    averages = LINES.map((l) =>
      chart!.addSeries(LineSeries, {
        color: l.color,
        lineStyle: l.style,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false
      })
    );
    volume = chart.addSeries(HistogramSeries, { color: '#71717a', priceFormat: { type: 'volume' }, priceLineVisible: false, lastValueVisible: false }, 1);
    chart.panes().forEach((pane, i) => pane.setStretchFactor(i === 0 ? 4 : 1));
    chart.subscribeCrosshairMove((e) => {
      if (e.sourceEvent && !moved) {
        chart!.clearCrosshairPosition();
        return;
      }
      const i = e.logical;
      hovered = i != null && i >= 0 && i < (data?.bars.length ?? 0) ? i : null;
    });
    const shown = new ResizeObserver(() => {
      if (host.clientWidth) return showRecent();
      moved = false;
      leave();
    });
    shown.observe(host);
    ready = true;
    return () => {
      shown.disconnect();
      chart?.remove();
    };
  });

  // Numbers here only place pixels. Every figure shown as text below comes from
  // the backend's decimal strings.
  function draw(d: Chart | null) {
    hovered = null;
    moved = false;
    const bars = d?.bars ?? [];
    const currency = d?.currency ?? 'KRW';
    // A hollow candle has no fill to lend the price line, so its colour is set here.
    const last = bars.at(-1);
    candles.applyOptions({ priceLineColor: last && +last.close < +last.open ? DOWN : UP, priceFormat: { type: 'custom', minMove: currency === 'USD' ? 0.01 : 1, formatter: (p: number) => native(String(p), currency) } });
    candles.setData(bars.map((b) => ({ time: b.date, open: +b.open, high: +b.high, low: +b.low, close: +b.close })));
    volume.setData(bars.map((b) => ({ time: b.date, value: +b.volume })));
    averages.forEach((line, i) => {
      const values = d?.sma[i]?.values ?? [];
      line.setData(bars.map((b, j) => (values[j] == null ? { time: b.date } : { time: b.date, value: +values[j] })));
    });
    rangeDue = bars.length > 0;
    showRecent();
  }

  function showRecent() {
    if (!rangeDue || !data || !host.clientWidth) return;
    // The chart sizes itself in its own observer; the next frame is after it.
    requestAnimationFrame(() => {
      const n = data?.bars.length ?? 0;
      if (!rangeDue || !n || !host?.clientWidth) return;
      rangeDue = false;
      chart!.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - VISIBLE_BARS), to: n + 2 });
    });
  }

  $effect(() => {
    if (ready) draw(data);
  });

  function step(e: KeyboardEvent) {
    const last = (data?.bars.length ?? 0) - 1;
    if (!data || last < 0) return;
    const to = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const i = Math.max(0, Math.min(last, to));
    const range = chart!.timeScale().getVisibleLogicalRange();
    if (range && (i < range.from || i > range.to)) {
      const half = (range.to - range.from) / 2;
      chart!.timeScale().setVisibleLogicalRange({ from: i - half, to: i + half });
    }
    const target = data.bars[i]!;
    chart!.setCrosshairPosition(+target.close, target.date, candles);
    hovered = i;
  }

  function leave() {
    chart?.clearCrosshairPosition();
    hovered = null;
  }
</script>

<div class="flex h-full flex-col text-xs text-zinc-300">
  {#if store.security}
    <header class="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 pt-2">
      <h3 class="text-sm font-medium text-zinc-100" data-testid="chart-title">
        {store.security.name} <span class="text-xs font-normal text-zinc-400">{store.security.code} · 일봉</span>
      </h3>
      {#if data}
        <span class="text-zinc-400">
          {PROVIDER[data.provider] ?? data.provider} · {data.adjusted ? '수정주가' : '원가격'} · {new Date(data.asOf).toLocaleString('ko-KR')} 받음
        </span>
      {/if}
      <button
        class="ml-auto min-h-6 rounded px-2 text-zinc-200 hover:bg-zinc-700 disabled:opacity-50"
        onclick={() => store.refresh()}
        disabled={store.busy}>{store.busy ? '받는 중…' : '일봉 새로 받기'}</button
      >
    </header>
  {/if}
  {#if store.error}
    <p role="alert" class="px-3 pt-1 text-red-300">일봉을 읽지 못했습니다: {store.error}</p>
  {/if}

  {#if data && bar}
    <dl class="flex flex-wrap gap-x-3 gap-y-0.5 px-3 py-1 tabular-nums [&_dd]:text-zinc-100 [&_dt]:text-zinc-400 [&>div]:flex [&>div]:gap-1" data-testid="chart-values">
      <div>
        <dt class="sr-only">거래일</dt>
        <dd data-testid="chart-date">{bar.date}</dd>
        {#if !bar.finished}<dd class="rounded bg-amber-500/20 px-1 text-amber-200!">미완성 봉</dd>{/if}
      </div>
      <div><dt>시</dt><dd>{price(bar.open)}</dd></div>
      <div><dt>고</dt><dd>{price(bar.high)}</dd></div>
      <div><dt>저</dt><dd>{price(bar.low)}</dd></div>
      <div><dt>종</dt><dd data-testid="chart-close">{price(bar.close)}</dd></div>
      <div><dt>거래량</dt><dd>{qty(bar.volume)}</dd></div>
      {#each data.sma as line, i (line.window)}
        <div class="items-center">
          <svg width="20" height="4" aria-hidden="true"
            ><line x1="0" y1="2" x2="20" y2="2" stroke={LINES[i]?.color} stroke-width="2" stroke-dasharray={LINES[i]?.dash} /></svg
          >
          <dt>{line.window}일 평균{averageAt < index ? '(전일)' : ''}</dt>
          <dd data-testid="sma-{line.window}">{price(line.values[averageAt])}</dd>
        </div>
      {/each}
    </dl>
  {/if}

  <div class="relative min-h-0 flex-1">
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      bind:this={host}
      class="h-full focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-zinc-300 {data ? '' : 'invisible'}"
      role="group"
      aria-label="{store.security?.name ?? ''} 일봉 차트. 왼쪽 · 오른쪽 화살표로 날짜를 옮깁니다."
      tabindex={data ? 0 : -1}
      onpointermovecapture={(e) => (moved ||= e.movementX !== 0 || e.movementY !== 0)}
      onpointerdowncapture={() => (moved = true)}
      onkeydown={step}
      onblur={leave}
      data-testid="chart"
    ></div>
    {#if !data}
      <div class="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-zinc-400">
        {#if store.busy}
          <p>일봉을 불러오는 중…</p>
        {:else if store.security}
          <button class="min-h-6 rounded px-2 text-zinc-200 hover:bg-zinc-700" onclick={() => store.refresh()}>다시 받기</button>
        {:else}
          <p>보유 종목이나 관심종목의 이름을 누르면 차트가 열립니다.</p>
          <button class="min-h-6 rounded px-2 text-zinc-200 underline underline-offset-2 hover:text-zinc-100" onclick={onpick}>보유 종목 보기</button>
        {/if}
      </div>
    {/if}
  </div>

  {#if data}
    <footer class="flex flex-wrap justify-between gap-x-4 px-3 py-1 text-zinc-400">
      <span>상승 빈 봉(빨강) · 하락 찬 봉(파랑)</span>
      <!-- Licence notice; keep it visible (docs/research/stack-versions.md). -->
      <a class="hover:text-zinc-200" href="https://www.tradingview.com/" target="_blank" rel="noreferrer"
        >TradingView Lightweight Charts™, Copyright (с) 2025 TradingView, Inc.</a
      >
    </footer>
  {/if}
</div>
