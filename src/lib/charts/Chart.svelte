<script lang="ts">
  import { onMount } from 'svelte';
  import {
    CandlestickSeries,
    createChart,
    createSeriesMarkers,
    HistogramSeries,
    LineSeries,
    LineStyle,
    PriceScaleMode,
    type IChartApi,
    type IPriceLine,
    type ISeriesApi,
    type ISeriesMarkersPluginApi,
    type LogicalRange,
    type SeriesType
  } from 'lightweight-charts';
  import type { Chart, Comparison } from '#lib/api/client.ts';
  import type { CompareStore } from '#lib/compare/store.svelte.ts';
  import { DASH, krw, native, num, pct, qty, signClass } from '#lib/format.ts';
  import type { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import { theme } from '#lib/theme.svelte.ts';
  import { COLORS, DASHES, frame } from './colors.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import { Fill } from './fill.ts';
  import type { ChartStore } from './store.svelte.ts';
  import { defOf, label, lineLook, type Interval, type Study } from './studies.ts';
  import { SpanMark } from './span.ts';
  import Studies from './Studies.svelte';

  let {
    store,
    portfolio,
    compare,
    oncompare,
    onpick,
    onmaximize
  }: { store: ChartStore; portfolio: PortfolioStore; compare: CompareStore; oncompare: () => void; onpick: () => void; onmaximize: () => void } = $props();

  // Direction and lines never rest on colour alone: rising candles are hollow,
  // and each indicator line has a dash.
  const INTERVALS = [
    { id: 'day', label: '일' },
    { id: 'week', label: '주' },
    { id: 'month', label: '월' }
  ] as const;
  const BAR: Record<Interval, string> = { day: '일봉', week: '주봉', month: '월봉' };
  // Bars to show: about these spans, not exact dates. The first is what a chart opens with.
  const SPANS: Record<Interval, [string, number][]> = {
    day: [['6개월', 130], ['3개월', 65], ['1년', 250], ['전체', Infinity]],
    week: [['2년', 104], ['1년', 52], ['전체', Infinity]],
    month: [['전체', Infinity]]
  };
  const colors = $derived(COLORS[theme.now]);
  const PROVIDER: Record<string, string> = { toss: '토스증권', kis: '한국투자증권', mock: '모의 자료' };

  let host: HTMLDivElement;
  let chart: IChartApi | undefined;
  let candles: ISeriesApi<'Candlestick'>;
  let volume: ISeriesApi<'Histogram'>;
  let drawn: ISeriesApi<SeriesType>[] = []; // of the indicators
  let averageLine: IPriceLine | undefined;
  let extremes: ISeriesMarkersPluginApi<string> | undefined;
  let studies: Studies;
  // The panes under the volume, one per indicator, and how high the user made them.
  let own = $state.raw<{ key: string; top: number }[]>([]);
  const stretch = new Map<string, number>();
  let ready = $state(false);
  let hovered = $state<number | null>(null);
  // The chart opens under a mouse that just clicked a name. Until it really
  // moves, that is not a wish to read some past day.
  let moved = false;
  // Behind another tab the chart has no width, and a range set then is lost.
  let rangeDue = false;

  // Measuring: two bars chosen on the chart, and what the backend says happened between them.
  let measuring = $state(false);
  let ends = $state.raw<number[]>([]);
  let measured = $state.raw<{ view: Comparison | null; error: string } | null>(null);
  const mark = new SpanMark();

  const data = $derived(store.data);
  const index = $derived(data ? Math.min(hovered ?? Infinity, data.bars.length - 1) : -1);
  const bar = $derived(data?.bars[index]);
  const price = (v: string | null | undefined, signed = false) => native(v, data?.currency ?? 'KRW', signed);
  const held = $derived(data && portfolio.data?.holdings.find((h) => h.market === data.market && h.code === data.code));

  type Row = { study: Study; def: NonNullable<ReturnType<typeof defOf>>; lines: Chart['indicators'][number]['lines'] };
  /** The indicators there are numbers for: a new one appears when its answer comes. */
  const rows = $derived(
    store.settings.studies.flatMap((study): Row[] => {
      const def = defOf(store.catalog, study.key);
      const lines = data?.indicators.find((x) => x.key === study.key)?.lines;
      return def && lines ? [{ study, def, lines }] : [];
    })
  );
  const shown = $derived(rows.filter((r) => !r.study.hidden));

  const show = (def: Row['def'], v: string | null | undefined) =>
    def.pane === 'price' || def.id === 'atr' ? price(v) : def.pane === 'volume' || def.id === 'obv' ? krw(v) : num(v);
  const ink = (c: ReturnType<typeof lineLook>['color']) => (typeof c === 'number' ? colors.lines[c]! : c === 'neutral' ? colors.volume : colors[c]);

  /** An unfinished bar has no value yet; the previous one is shown, and `before` says so. */
  function valueAt(line: Row['lines'][number]) {
    const before = line.offset === 0 && !!bar && !bar.finished;
    return { value: line.values[index - line.offset - (before ? 1 : 0)], before };
  }

  onMount(() => {
    chart = createChart(host, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, attributionLogo: true },
      crosshair: { mode: 0 },
      localization: { locale: 'ko-KR', dateFormat: 'yyyy-MM-dd' }
    });
    candles = chart.addSeries(CandlestickSeries, { upColor: 'transparent' });
    extremes = createSeriesMarkers(candles, []) as unknown as ISeriesMarkersPluginApi<string>;
    chart.timeScale().subscribeVisibleLogicalRangeChange(markExtremes);
    volume = chart.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, priceLineVisible: false, lastValueVisible: false }, 1);
    chart.panes().forEach((pane, i) => pane.setStretchFactor(i === 0 ? 4 : 0.8));
    candles.attachPrimitive(mark);
    chart.subscribeCrosshairMove((e) => {
      if (e.sourceEvent && !moved) {
        chart!.clearCrosshairPosition();
        return;
      }
      const i = e.logical;
      hovered = i != null && i >= 0 && i < (data?.bars.length ?? 0) ? i : null;
    });
    const onScreen = new ResizeObserver(() => {
      if (host.clientWidth) return showRecent();
      moved = false;
      leave();
    });
    onScreen.observe(host);
    ready = true;
    store.loadCatalog();
    portfolio.open(); // for the average price
    return () => {
      onScreen.disconnect();
      paneSizes?.disconnect();
      chart?.remove();
    };
  });

  // Numbers here only place pixels. Every figure shown as text below comes from
  // the backend's decimal strings.
  function draw(d: Chart | null) {
    hovered = measured = null;
    ends = [];
    moved = false;
    const bars = d?.bars ?? [];
    const currency = d?.currency ?? 'KRW';
    candles.applyOptions({ priceFormat: { type: 'custom', minMove: currency === 'USD' ? 0.01 : 1, formatter: (p: number) => native(String(p), currency) } });
    candles.setData(bars.map((b) => ({ time: b.date, open: +b.open, high: +b.high, low: +b.low, close: +b.close })));
    volume.setData(bars.map((b) => ({ time: b.date, value: +b.volume })));
    rangeDue = bars.length > 0;
    showRecent();
  }

  // Apart from draw(), so that changing the theme leaves the dates in view alone.
  function paint() {
    const { up, down, volume: bars } = colors;
    chart!.applyOptions(frame(theme.now));
    // A hollow candle has no fill to lend the price line, so its colour is set here.
    const last = data?.bars.at(-1);
    candles.applyOptions({ borderUpColor: up, wickUpColor: up, downColor: down, borderDownColor: down, wickDownColor: down, priceLineColor: last && +last.close < +last.open ? down : up });
    volume.applyOptions({ color: bars });
    markExtremes(chart!.timeScale().getVisibleLogicalRange(), true);
  }

  // The highest and lowest price in view, named where they are.
  let marked = '';
  function markExtremes(range: LogicalRange | null, repaint = false) {
    const bars = data?.bars ?? [];
    let [high, low] = [-1, -1];
    if (range) {
      for (let i = Math.max(0, Math.ceil(range.from)); i <= Math.min(bars.length - 1, Math.floor(range.to)); i++) {
        if (high < 0 || +bars[i]!.high > +bars[high]!.high) high = i;
        if (low < 0 || +bars[i]!.low < +bars[low]!.low) low = i;
      }
    }
    const key = `${data?.barSetId} ${data?.interval} ${high} ${low}`;
    if (key === marked && !repaint) return;
    marked = key;
    extremes?.setMarkers(
      high < 0
        ? []
        : [
            { time: bars[high]!.date, position: 'aboveBar' as const, shape: 'arrowDown' as const, size: 0.6, color: colors.text, text: `최고 ${price(bars[high]!.high)}` },
            { time: bars[low]!.date, position: 'belowBar' as const, shape: 'arrowUp' as const, size: 0.6, color: colors.text, text: `최저 ${price(bars[low]!.low)}` }
          ].sort((a, b) => a.time.localeCompare(b.time))
    );
  }

  let paneSizes: ResizeObserver | undefined;
  function drawStudies(rows: Row[], bars: Chart['bars'], future: string[]) {
    const panes = chart!.panes();
    own.forEach(({ key }, i) => panes[i + 2] && stretch.set(key, panes[i + 2]!.getStretchFactor()));
    for (const s of drawn) chart!.removeSeries(s); // an emptied pane goes with its last series
    drawn = [];
    const times = [...bars.map((b) => b.date), ...future];
    const keys: string[] = [];
    for (const { study, def, lines } of rows) {
      const pane = def.pane === 'price' ? 0 : def.pane === 'volume' ? 1 : 2 + keys.length;
      if (def.pane === 'own') keys.push(study.key);
      const edges = new Map<string, (number | null)[]>();
      const made = lines.map((line, i) => {
        const look = lineLook(def, study, i);
        const kind = def.lines[i]!.kind;
        const values: (number | null)[] = Array(line.offset > 0 ? times.length : bars.length).fill(null);
        line.values.forEach((v, j) => {
          const at = j + line.offset;
          if (v != null && at >= 0 && at < values.length) values[at] = +v;
        });
        edges.set(line.id, values);
        const common = { color: ink(look.color), priceLineVisible: false, lastValueVisible: def.pane === 'own' && kind !== 'histogram' };
        const points = values.map((value, j) => (value === null ? { time: times[j]! } : { time: times[j]!, value }));
        const series =
          kind === 'histogram'
            ? chart!.addSeries(HistogramSeries, common, pane)
            : chart!.addSeries(
                LineSeries,
                {
                  ...common,
                  lineStyle: DASHES[look.dash].style,
                  lineWidth: def.group === 'band' ? 1 : 2,
                  crosshairMarkerVisible: false,
                  ...(kind === 'dots' && { lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 1.5 })
                },
                pane
              );
        if (def.pane !== 'volume') series.applyOptions({ priceFormat: { type: 'custom', minMove: 0.01, formatter: (p: number) => show(def, String(p)) } });
        else series.applyOptions({ priceFormat: { type: 'volume' } });
        series.setData(points);
        drawn.push(series);
        return series;
      });
      for (const level of def.levels) made[0]!.createPriceLine({ price: level, color: colors.edge, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });
      const [a, b] = def.fill.map((id) => edges.get(id));
      if (a && b) made[0]!.attachPrimitive(new Fill(a, b, ink(def.group === 'band' ? lineLook(def, study, 0).color : 'neutral') + '1f'));
    }
    const now = chart!.panes();
    keys.forEach((key, i) => now[i + 2]?.setStretchFactor(stretch.get(key) ?? 1.2));
    // Each pane is named where it is, also after a drag of the line between two.
    const place = () => {
      const from = host.getBoundingClientRect().top;
      const elements = chart!.panes().map((p) => p.getHTMLElement());
      own = keys.map((key, i) => ({ key, top: (elements[i + 2]?.getBoundingClientRect().top ?? from) - from }));
    };
    paneSizes?.disconnect();
    const sizes = (paneSizes = new ResizeObserver(place));
    // The chart makes and sizes the elements of new panes within a frame or two.
    const watch = () => {
      if (sizes !== paneSizes || !host?.isConnected) return;
      const elements = chart!.panes().map((p) => p.getHTMLElement());
      if (!elements.every((el) => el?.isConnected)) return void requestAnimationFrame(watch);
      for (const el of elements) sizes.observe(el!);
    };
    requestAnimationFrame(watch);
  }

  function view(count: number) {
    const n = data?.bars.length ?? 0;
    const ahead = Math.min(26, data?.futureDates.length ?? 0);
    if (n) chart!.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - count), to: n + Math.max(2, ahead) });
  }

  function showRecent() {
    if (!rangeDue || !data || !host.clientWidth) return;
    // The chart sizes itself in its own observer; the next frame is after it.
    requestAnimationFrame(() => {
      if (!rangeDue || !data?.bars.length || !host?.clientWidth) return;
      rangeDue = false;
      view(SPANS[data.interval][0]![1]);
    });
  }

  // New numbers for the same bars, as after adding an indicator, must not move the view.
  let on: string | undefined;
  $effect(() => {
    const next = data && `${data.barSetId} ${data.interval}`;
    if (!ready || next === on) return;
    on = next ?? undefined;
    draw(data);
  });
  $effect(() => {
    if (ready) drawStudies(shown, data?.bars ?? [], data?.futureDates ?? []);
  });
  $effect(() => {
    if (ready) paint();
  });
  $effect(() => {
    if (!ready) return;
    chart!.priceScale('right', 0).applyOptions({ mode: store.settings.log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal });
    // The library also keeps this as the default for panes made later, so the last word must be the plain scale.
    chart!.priceScale('right', 1).applyOptions({ mode: PriceScaleMode.Normal });
  });
  $effect(() => {
    if (!ready) return;
    if (averageLine) candles.removePriceLine(averageLine);
    averageLine = held ? candles.createPriceLine({ price: +held.avgPrice, color: colors.line, lineWidth: 1, lineStyle: LineStyle.LargeDashed, axisLabelVisible: true, title: '평균단가' }) : undefined;
  });

  /** Takes one end of the span to measure; a third choice starts over. */
  async function pick(i: number) {
    const [bars, security] = [data?.bars, store.security];
    if (!bars || !security || i < 0 || i >= bars.length || (ends.length === 1 && i === ends[0])) return;
    measured = null;
    if (ends.length !== 1) return void (ends = [i]);
    const mine = (ends = [ends[0]!, i].sort((a, b) => a - b));
    // A week or month closes on its last day.
    const answer = await store.measure(security, bars[mine[0]!]!.through, bars[mine[1]!]!.through);
    if (mine === ends) measured = answer;
  }
  // Not the library's click: it takes a second one within half a second for a double click and drops it.
  let pressed = { x: 0, y: 0 };
  function clicked(e: MouseEvent) {
    const x = e.clientX - host.getBoundingClientRect().left;
    const dragged = Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 4;
    if (!measuring || dragged || x > chart!.timeScale().width()) return;
    const i = chart!.timeScale().coordinateToLogical(x);
    if (i !== null) pick(i);
  }
  function toggleMeasure() {
    measuring = !measuring;
    ends = [];
    measured = null;
  }
  $effect(() => {
    if (!ready) return;
    const [a, b = hovered ?? a] = ends;
    mark.set(measuring && a !== undefined ? [a, b!] : null, colors.line);
  });

  function step(e: KeyboardEvent) {
    if (measuring && (e.key === 'Enter' || e.key === 'Escape')) {
      e.preventDefault();
      if (e.key === 'Enter') pick(index);
      else toggleMeasure();
      return;
    }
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

{#snippet sample(def: Row['def'], study: Study, i: number)}
  {const look = $derived(lineLook(def, study, i))}
  <svg width="16" height="8" aria-hidden="true"
    >{#if def.lines[i]!.kind === 'histogram'}<rect x="5" width="6" height="8" fill={ink(look.color)} />{:else if def.lines[i]!.kind === 'dots'}<circle cx="8" cy="4" r="2" fill={ink(look.color)} />{:else}<line x1="0" y1="4" x2="16" y2="4" stroke={ink(look.color)} stroke-width="2" stroke-dasharray={DASHES[look.dash].dash} />{/if}</svg
  >
{/snippet}

{#snippet legend({ study, def, lines }: Row)}
  <span class="flex flex-wrap items-center gap-x-1.5 whitespace-nowrap tabular-nums {study.hidden ? 'opacity-55' : ''}" data-testid="study-{study.key}">
    <button class="min-h-6 rounded text-muted-foreground underline-offset-3 hover:text-foreground hover:underline" title="{def.name} 설정" onclick={() => studies.open(study.key)}>{label(def, study.key)}</button>
    {#if study.hidden}
      <span class="text-muted-foreground">숨김</span>
    {:else if store.settings.brief && def.pane !== 'own'}
      {#each lines as line, i (line.id)}{#if def.group !== 'band' || i === 0}{@render sample(def, study, i)}{/if}{/each}
    {:else if lines.every((l) => l.values.every((v) => v == null))}
      <span class="text-warn">자료가 모자랍니다</span>
    {:else}
      {#each lines as line, i (line.id)}
        {const at = $derived(valueAt(line))}
        <!-- Supertrend has one line at a time: up or down. -->
        {#if def.id !== 'supertrend' || at.value != null}
          <span class="flex items-center gap-1" title={def.lines[i]!.label}>
            {@render sample(def, study, i)}
            {#if lines.length > 1}<span class="text-muted-foreground">{def.lines[i]!.label}</span>{/if}
            <span class="text-foreground">{at.value == null ? DASH : show(def, at.value)}</span>
          </span>
        {/if}
      {/each}
      {#if lines.some((l) => valueAt(l).before)}<span class="text-muted-foreground">(직전 봉)</span>{/if}
    {/if}
  </span>
{/snippet}

<div class="flex h-full flex-col text-[13px] text-foreground/85">
  {#if store.security}
    <header class="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-3">
      <h3 class="text-[15px] font-semibold tracking-tight text-foreground" data-testid="chart-title">
        {store.security.name} <span class="text-xs font-normal text-muted-foreground">{store.security.code} · {BAR[data?.interval ?? store.settings.interval]}</span>
      </h3>
      {#if data}
        <span class="text-xs text-muted-foreground">
          {PROVIDER[data.provider] ?? data.provider} · {data.adjusted ? '수정주가' : '원가격'} · {new Date(data.asOf).toLocaleString('ko-KR')} 받음
        </span>
      {/if}
      <button
        class="btn btn-outline ml-auto"
        onclick={() => store.refresh()}
        disabled={store.busy}>{store.busy ? '받는 중…' : '시세 새로 받기'}</button
      >
    </header>
  {/if}
  {#if data}
    <div class="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 pt-2 text-xs" role="toolbar" aria-label="차트 도구">
      <Segmented options={INTERVALS} label="봉 주기" bind:value={() => store.settings.interval, (interval) => store.set({ interval })} />
      <span class="flex" role="group" aria-label="보이는 기간">
        {#each SPANS[data.interval] as [name, count] (name)}<button class="btn px-2" onclick={() => view(count)}>{name}</button>{/each}
      </span>
      <button class="btn px-2 {store.settings.log ? 'bg-muted' : 'text-muted-foreground'}" aria-pressed={store.settings.log} title="같은 비율의 움직임을 같은 높이로 그립니다" onclick={() => store.set({ log: !store.settings.log })}>로그 눈금</button>
      <span class="ml-auto flex gap-1.5">
      <button class="btn btn-outline {measuring ? 'bg-muted!' : ''}" aria-pressed={measuring} title="두 봉 사이의 수익률, 최대 낙폭, 변동성을 잽니다" onclick={toggleMeasure}><Icon name="measure" size={14} />구간 재기</button>
      <button
        class="btn btn-outline"
        title="이 종목을 비교에 넣고 비교 화면을 엽니다"
        onclick={() => {
          oncompare();
          if (store.security) compare.add(store.security);
        }}><Icon name="compare" size={14} />비교</button
      >
      <button class="btn btn-outline" onclick={() => studies.open()}><Icon name="study" size={14} />지표</button>
      <button class="btn btn-outline px-2" aria-pressed={store.maximized} aria-label="차트 크게 보기" title={store.maximized ? '원래 크기로' : '차트 크게 보기'} onclick={onmaximize}
        ><Icon name={store.maximized ? 'shrink' : 'expand'} size={14} /></button
      ></span>
    </div>
  {/if}
  <Studies bind:this={studies} {store} />
  {#if store.error}
    <p role="alert" class="px-4 pt-1 text-danger">일봉을 읽지 못했습니다: {store.error}</p>
  {/if}

  {#if data && bar}
    <dl class="flex flex-wrap gap-x-3.5 gap-y-1 px-4 py-2 text-xs tabular-nums [&_dd]:text-foreground [&_dt]:text-muted-foreground [&>div]:flex [&>div]:gap-1" data-testid="chart-values">
      <div>
        <dt class="sr-only">거래일</dt>
        <dd data-testid="chart-date">{bar.date}</dd>
        {#if !bar.finished}<dd class="badge text-warn!">미완성 봉</dd>{/if}
      </div>
      <div><dt>시</dt><dd>{price(bar.open)}</dd></div>
      <div><dt>고</dt><dd>{price(bar.high)}</dd></div>
      <div><dt>저</dt><dd>{price(bar.low)}</dd></div>
      <div><dt>종</dt><dd data-testid="chart-close">{price(bar.close)}</dd>
        {#if bar.changeRatePct != null}<dd title="앞 봉 종가와 견준 값" data-testid="chart-change"><span class={signClass(bar.change)}>{price(bar.change, true)} ({pct(bar.changeRatePct, true)})</span></dd>{/if}</div>
      <div><dt>거래량</dt><dd>{qty(bar.volume)}</dd></div>
      {#if held}<div><dt>평균단가</dt><dd data-testid="average-price">{price(held.avgPrice)}</dd></div>{/if}
    </dl>
    {#if rows.some((r) => r.def.pane !== 'own')}
      <ul class="flex flex-wrap items-center gap-x-3 px-4 pb-1 text-xs" aria-label="가격과 거래량 위의 지표">
        <li>
          <button class="btn min-h-6 px-1.5" aria-expanded={!store.settings.brief} aria-label="지표 값" title={store.settings.brief ? '지표 값 펴기' : '지표 값 접기'} onclick={() => store.set({ brief: !store.settings.brief })}
            ><Icon name="fold" size={12} class={store.settings.brief ? '-rotate-90' : ''} /></button
          >
        </li>
        {#each rows.filter((r) => r.def.pane !== 'own') as r (r.study.key)}<li>{@render legend(r)}</li>{/each}
      </ul>
    {/if}
  {/if}

  {#if data && measuring}
    <div class="mx-4 mb-2 flex min-h-9 items-center gap-3 rounded-[10px] bg-muted/60 py-1 pr-1 pl-3 text-xs" role="status" data-testid="measure">
      {#if measured?.error}
        <span class="flex-1 text-danger">재지 못했습니다: {measured.error}</span>
      {:else if measured?.view}
        {const { from, to } = $derived(measured.view)}
        {const m = $derived(measured.view.items[0]!)}
        <dl class="flex flex-1 flex-wrap gap-x-4 gap-y-1 tabular-nums [&_dd]:text-foreground [&_dt]:text-muted-foreground [&>div]:flex [&>div]:gap-1.5">
          <div><dt class="sr-only">기간</dt><dd>{from} ~ {to}</dd><dd class="text-muted-foreground!">{m.days}거래일{data.bars[ends[1]!]?.finished === false ? ' · 미완성 봉 제외' : ''}</dd></div>
          <div><dt>수익률</dt><dd><span class="font-medium {signClass(m.returnPct)}">{pct(m.returnPct, true)}</span></dd><dd class="text-muted-foreground!">{price(m.startClose)} → {price(m.endClose)}</dd></div>
          <div><dt>최대 낙폭</dt><dd>{pct(m.maxDrawdownPct)}</dd>{#if m.peakDate}<dd class="text-muted-foreground!">{m.peakDate.slice(5)} → {m.troughDate.slice(5)}</dd>{/if}</div>
          <div><dt>변동성(연)</dt><dd>{m.volatilityPct == null ? '20거래일 미만' : pct(m.volatilityPct)}</dd></div>
        </dl>
      {:else}
        <span class="flex-1 text-muted-foreground">
          {#if ends.length === 2}재는 중…{:else if ends.length}<span class="text-foreground">{data.bars[ends[0]!]?.through}</span> 종가부터입니다. 끝 봉을 누르세요.{:else}차트에서 시작 봉을 누르세요. 키보드는 화살표로 옮기고 Enter를 누릅니다.{/if}
        </span>
      {/if}
      <button class="btn px-2" aria-label="구간 재기 끝내기" title="끝내기" onclick={toggleMeasure}><Icon name="close" size={14} /></button>
    </div>
  {/if}

  <div class="relative min-h-0 flex-1">
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      bind:this={host}
      class="h-full focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring {data ? '' : 'invisible'}"
      role="group"
      aria-label="{store.security?.name ?? ''} {BAR[data?.interval ?? store.settings.interval]} 차트. 왼쪽 · 오른쪽 화살표로 날짜를 옮깁니다."
      tabindex={data ? 0 : -1}
      onpointermovecapture={(e) => (moved ||= e.movementX !== 0 || e.movementY !== 0)}
      onpointerdowncapture={(e) => ((moved = true), (pressed = { x: e.clientX, y: e.clientY }))}
      onclick={clicked}
      onkeydown={step}
      onblur={leave}
      data-testid="chart"
    ></div>
    {#if data}
      {#each own as { key, top } (key)}
        {const row = $derived(shown.find((r) => r.study.key === key))}
        {#if row}
          <div class="pointer-events-none absolute left-2 z-10 rounded bg-surface/80 px-1.5 text-xs [&_button]:pointer-events-auto" style:top="{top + 3}px">{@render legend(row)}</div>
        {/if}
      {/each}
    {:else}
      <div class="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
        {#if store.busy}
          <p>일봉을 불러오는 중…</p>
        {:else if store.security}
          <button class="btn btn-outline" onclick={() => store.refresh()}>다시 받기</button>
        {:else}
          <p>보유 종목이나 관심종목의 이름을 누르면 차트가 열립니다.</p>
          <button class="btn btn-outline" onclick={onpick}>보유 종목 보기</button>
        {/if}
      </div>
    {/if}
  </div>

  {#if data}
    <footer class="flex flex-wrap justify-between gap-x-4 px-4 py-2 text-xs text-muted-foreground">
      <span>상승 빈 봉(빨강) · 하락 찬 봉(파랑)</span>
      <!-- Licence notice; keep it visible (docs/research/stack-versions.md). -->
      <a class="hover:text-foreground/85" href="https://www.tradingview.com/" target="_blank" rel="noreferrer"
        >TradingView Lightweight Charts™, Copyright (с) 2025 TradingView, Inc.</a
      >
    </footer>
  {/if}
</div>
