<script lang="ts">
  import { onMount } from 'svelte';
  import { CandlestickSeries, HistogramSeries, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from 'lightweight-charts';
  import type { Api } from '#lib/api/client.ts';
  import type { components, operations } from '#lib/api/schema.d.ts';
  import { native, qty, when } from '#lib/format.ts';
  import { theme } from '#lib/theme.svelte.ts';
  import { frame } from './colors.ts';
  import { fitAll } from './fit.ts';
  import type { Security } from './store.svelte.ts';

  type Unit = NonNullable<NonNullable<operations['getMinutes']['parameters']['query']>['unit']>;

  // Covers the plot alone. What was last traded goes to the header, where the close of the day would be.
  let { api, security, unit, colors, tint, volumeOn, live = $bindable() }: {
    api: Api;
    security: Security;
    unit: `${Unit}`;
    colors: Record<'up' | 'down' | 'upLabel' | 'downLabel', string>;
    tint: (v: number) => string;
    volumeOn: boolean;
    live?: { status: string; trade?: { at: string; price: string }; provider?: string };
  } = $props();
  let host: HTMLDivElement;
  let chart: IChartApi;
  let candles: ISeriesApi<'Candlestick'>;
  let volume: ISeriesApi<'Histogram'>;
  let ready = $state(false);
  let failed = $state(false);
  let bars = $state.raw<components['schemas']['Minute'][]>([]);
  let picked = $state(''); // the time of the bar under the mouse
  const bar = $derived(bars.find((b) => b.at === picked) ?? bars.at(-1));
  const price = (v: string) => native(v, security.market === 'KR' ? 'KRW' : 'USD');
  // Lightweight Charts formats its axis in UTC. Shift only the display timestamps to KST.
  const time = (at: string) => (Date.parse(at) / 1000 + 9 * 3600) as UTCTimestamp;

  $effect(() => {
    if (!ready) return;
    const {up, down} = colors;
    const last = bars.at(-1);
    chart.applyOptions(frame(theme.now));
    candles.applyOptions({ upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, priceLineColor: last && +last.close < +last.open ? colors.downLabel : colors.upLabel });
    volume.setData(bars.map((b) => ({ time: time(b.at), value: +b.volume, color: tint(+b.close - +b.open) })));
  });
  $effect(() => {
    if (!ready) return;
    volume.applyOptions({ visible: volumeOn });
    candles.priceScale().applyOptions({ scaleMargins: { top: 0.06, bottom: volumeOn ? 0.22 : 0.06 } });
  });

  onMount(() => {
    const { market, code } = security;
    live = { status: '체결 대기' };
    chart = createChart(host, { autoSize: true, layout: { background: { color: 'transparent' } },
      localization: { locale: 'ko-KR', dateFormat: 'yyyy-MM-dd' }, timeScale: { timeVisible: true, secondsVisible: false } });
    candles = chart.addSeries(CandlestickSeries, { borderVisible: false, priceFormat: { type: 'custom', minMove: market === 'KR' ? 1 : 0.01, formatter: (p: number) => price(String(p)) } });
    volume = chart.addSeries(HistogramSeries, {priceFormat: {type: 'volume'}, priceScaleId:'volume', lastValueVisible: false, priceLineVisible: false});
    volume.priceScale().applyOptions({scaleMargins:{top:0.82, bottom:0}});
    chart.subscribeCrosshairMove((e) => (picked = bars[e.logical ?? -1]?.at ?? ''));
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
      live = { ...live, status: '체결 재연결 중' };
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
          if (live?.trade && Date.parse(tick.at) < Date.parse(live.trade.at)) return;
          if (resync) {
            resync = false;
            clearTimeout(refreshTimer);
            void refresh();
          }
          delay = 1000;
          live = { ...live, status: '최근 체결', trade: tick };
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
        live = { ...live!, provider: data.provider };
        candles.setData(data.bars.map(b => ({time: time(b.at), open: +b.open, high: +b.high, low: +b.low, close: +b.close})));
        if (!bars.length) fitAll(chart);
        bars = data.bars;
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

<section class="absolute inset-0 z-30 flex flex-col bg-surface" aria-label="{unit}분봉">
  <div class="flex flex-wrap items-center gap-x-3 px-3 pt-2 text-xs text-muted-foreground tabular-nums">
    {#if bar}
      <dl class="flex flex-wrap items-center gap-x-2 [&_dd]:text-foreground [&>div]:flex [&>div]:gap-1" data-testid="minute-values">
        <div><dt class="sr-only">시각</dt><dd>{when(bar.at)}</dd></div>
        <div><dt>시가</dt><dd>{price(bar.open)}</dd></div>
        <div><dt>고가</dt><dd>{price(bar.high)}</dd></div>
        <div><dt>저가</dt><dd>{price(bar.low)}</dd></div>
        <div><dt>종가</dt><dd class="font-medium">{price(bar.close)}</dd></div>
        <div><dt>거래량</dt><dd>{qty(bar.volume)}</dd></div>
      </dl>
    {:else if !failed}분봉을 불러오는 중…{/if}
    {#if failed}<span role="status" class="text-warn">분봉을 갱신하지 못했습니다. 15초 후 다시 시도합니다.</span>{/if}
  </div>
  <div bind:this={host} class="min-h-0 flex-1"></div>
</section>
