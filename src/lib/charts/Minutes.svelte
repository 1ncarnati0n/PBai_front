<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { CandlestickSeries, HistogramSeries, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from 'lightweight-charts';
  import type { Api } from '#lib/api/client.ts';
  import type { operations } from '#lib/api/schema.d.ts';
  import { money, qty } from '#lib/format.ts';
  import { theme } from '#lib/theme.svelte.ts';
  import { COLORS, frame } from './colors.ts';
  import type { Security } from './store.svelte.ts';

  type Unit = NonNullable<NonNullable<operations['getMinutes']['parameters']['query']>['unit']>;

  // `children` choose the length of a bar, as on the chart this one covers.
  let { api, security, unit, children }: { api: Api; security: Security; unit: `${Unit}`; children: Snippet } = $props();
  let host: HTMLDivElement;
  let chart: IChartApi;
  let candles: ISeriesApi<'Candlestick'>;
  let volume: ISeriesApi<'Histogram'>;
  let ready = $state(false);
  let source = $state('');
  let status = $state('체결 대기');
  let failed = $state(false);
  let trade = $state<{at: string; price: string} | null>(null);
  let latest = $state<{at: string; close: string; volume: string} | null>(null);
  const currency = $derived(security.market === 'KR' ? 'KRW' : 'USD');
  const clock = (at: string) => new Date(at).toLocaleTimeString('en-GB', { timeZone: 'Asia/Seoul', hourCycle:'h23' });

  $effect(() => {
    if (!ready) return;
    const {up, down, volume: color} = COLORS[theme.now];
    chart.applyOptions(frame(theme.now));
    candles.applyOptions({ upColor: up, downColor: down, wickUpColor: up, wickDownColor: down });
    volume.applyOptions({ color });
  });

  onMount(() => {
    const { market, code } = security;
    chart = createChart(host, { autoSize: true, layout: { background: { color: 'transparent' } },
      localization: { locale: 'ko-KR' }, timeScale: { timeVisible: true, secondsVisible: false } });
    candles = chart.addSeries(CandlestickSeries, { borderVisible: false, priceFormat: {type: 'price', precision: market === 'KR' ? 0 : 2, minMove: market === 'KR' ? 1 : 0.01} });
    volume = chart.addSeries(HistogramSeries, {priceFormat: {type: 'volume'}, priceScaleId:'volume', lastValueVisible: false, priceLineVisible: false});
    volume.priceScale().applyOptions({scaleMargins:{top:0.82, bottom:0}});
    candles.priceScale().applyOptions({scaleMargins:{top:0.06, bottom:0.22}});
    ready = true;
    const abort = new AbortController();
    let refreshTimer: ReturnType<typeof setTimeout>;
    let retry: ReturnType<typeof setTimeout>;
    let socket: WebSocket | undefined;
    let delay = 1000;
    let refreshing = false;
    let resync = false;
    function reconnect() {
      if (abort.signal.aborted) return;
      status = '체결 재연결 중';
      resync = true;
      retry = setTimeout(connect, delay);
      delay = Math.min(30000, delay * 2);
    }
    function connect() {
      try {
        socket = api.openTrades(market, code);
        socket.onmessage = ({data}) => {
          if (abort.signal.aborted) return;
          const tick = JSON.parse(data);
          if (!(+tick.price > 0) || !Number.isFinite(Date.parse(tick.at))) return;
          if (trade && Date.parse(tick.at) < Date.parse(trade.at)) return;
          if (resync) {
            resync = false;
            clearTimeout(refreshTimer);
            void refresh();
          }
          delay = 1000;
          status = '최근 체결';
          trade = tick;
        };
        socket.onclose = reconnect;
      } catch { reconnect(); }
    }
    // The trade stream may skip ticks. Only broker candles determine OHLCV.
    async function refresh() {
      if (refreshing || abort.signal.aborted) return;
      refreshing = true;
      try {
        const {data} = await api.GET('/api/v1/minutes/{market}/{code}', { params: { path: {market, code}, query: { unit: +unit as Unit } }, signal: abort.signal });
        if (abort.signal.aborted) return;
        if (!data?.bars.length) throw new Error();
        source = {mock:'모의 자료', toss:'토스증권', kis:'한국투자증권'}[data.provider];
        // Lightweight Charts formats its axis in UTC. Shift only the display timestamps to KST.
        const bars = data.bars.map(b => ({time: (Date.parse(b.at) / 1000 + 9 * 3600) as UTCTimestamp, open: +b.open, high: +b.high, low: +b.low, close: +b.close, value: +b.volume}));
        candles.setData(bars);
        volume.setData(bars);
        if (!latest) chart.timeScale().fitContent();
        latest = data.bars.at(-1)!;
        failed = false;
      } catch { failed = true; }
      refreshing = false;
      if (!abort.signal.aborted) refreshTimer = setTimeout(refresh, 15000);
    }
    void refresh();
    connect();
    return () => {
      abort.abort();
      clearTimeout(refreshTimer);
      clearTimeout(retry);
      socket?.close();
      chart.remove();
    };
  });
</script>

<section class="absolute inset-0 z-50 flex flex-col bg-surface text-[13px] text-foreground" aria-label="{unit}분봉">
  <header class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-3 py-2">
    <span class="font-semibold">{security.name}</span>
    <span class="tabular-nums" data-testid="trade">{status} {#if trade}{money(trade.price,currency)} · {clock(trade.at)}{#if security.market === 'US'} · 뉴욕 {new Date(trade.at).toLocaleTimeString('en-GB',{timeZone:'America/New_York',hourCycle:'h23'})}{/if}{/if}</span>
    <div class="ml-auto flex items-center gap-0.5" role="toolbar" aria-label="차트 도구">{@render children()}</div>
  </header>
  <div class="flex flex-wrap gap-x-3 px-3 py-2 text-xs text-muted-foreground tabular-nums">
    {#if latest}
      <span>{source} · 원가격 · 한국 시간</span>
      <span>{new Date(latest.at).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'})} {clock(latest.at).slice(0,5)} · 종가 {money(latest.close,currency)} · 거래량 {qty(latest.volume)}</span>
    {:else if !failed}분봉을 불러오는 중…{/if}
    {#if failed}<span role="status" class="text-warn">분봉을 갱신하지 못했습니다. 15초 후 다시 시도합니다.</span>{/if}
  </div>
  <div bind:this={host} class="min-h-0 flex-1"></div>
  <footer class="flex flex-wrap justify-between gap-x-2 border-t border-border px-3 py-2 text-xs text-muted-foreground">
    <span>분봉은 15초마다 갱신합니다. 최근 체결과 차이가 날 수 있습니다.</span>
    <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView Lightweight Charts™, Copyright (с) 2025 TradingView, Inc.</a>
  </footer>
</section>
