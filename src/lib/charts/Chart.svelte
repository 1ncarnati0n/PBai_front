<script lang="ts">
  import NoteEditor from '#lib/review/NoteEditor.svelte';
  import Minutes from './Minutes.svelte';
  import Dropdown from '#lib/ui/Dropdown.svelte';
  import { onMount, untrack, type ComponentProps } from 'svelte';
  import {
    AreaSeries,
    BarSeries,
    CandlestickSeries,
    createChart,
    HistogramSeries,
    LineSeries,
    LineStyle,
    LineType,
    PriceScaleMode,
    type IChartApi,
    type IPriceLine,
    type ISeriesApi,
    type LogicalRange,
    type SeriesType
  } from 'lightweight-charts';
  import type { Chart, ChartLine, Comparison } from '#lib/api/client.ts';
  import { DASH, krw, money, native, num, pct, qty, signClass, UNIT, when } from '#lib/format.ts';
  import type { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import { theme } from '#lib/theme.svelte.ts';
  import { COLORS, DASHES, frame } from './colors.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import { moveChoice } from '#lib/ui/choices.ts';
  import StylePreview from './StylePreview.svelte';
  import { Extremes } from './extremes.ts';
  import { Fill } from './fill.ts';
  import type { ChartStore } from './store.svelte.ts';
  import { defOf, label, lineLook, MINUTES, SPANS, STYLES, VOLUME, type Interval, type Study } from './studies.ts';
  import { LineMarks, placeOf, type Kind, type Part, type Placed, type Point } from './lines.ts';
  import Lines from './Lines.svelte';
  import { SpanMark } from './span.ts';
  import Studies from './Studies.svelte';
  import ChartMenu from './ChartMenu.svelte';

  let {
    store,
    portfolio,
    onpick,
    onmaximize
  }: { store: ChartStore; portfolio: PortfolioStore; onpick: () => void; onmaximize: () => void } = $props();

  const INTERVALS = [
    { id: 'day', label: '일' },
    { id: 'week', label: '주' },
    { id: 'month', label: '월' },
    { id: 'year', label: '년' }
  ] as const;
  const UNITS = MINUTES.map((id) => ({ id, label: `${id}분` }));
  let unitBefore = $state<(typeof MINUTES)[number]>('1'); // which the button goes on naming
  const intraday = $derived(!!store.settings.minutes);
  const unit = $derived(store.settings.minutes ?? unitBefore);
  let live = $state.raw<ComponentProps<typeof Minutes>['live']>();
  const clock = (at: string, timeZone = 'Asia/Seoul') => new Date(at).toLocaleTimeString('en-GB', { timeZone, hourCycle: 'h23' });
  const palettes = [{ id: 'kr', label: '한국식' }, { id: 'us', label: '미국식' }] as const;
  const types = Object.keys(STYLES) as (keyof typeof STYLES)[];
  const data = $derived(store.data);
  const missingHA = $derived(!!data?.bars.some((b) => !b.heikinAshi));
  const style = $derived(store.settings.style === 'heikin' && missingHA ? 'candle' : store.settings.style);
  const closeOnly = $derived(style === 'line' || style === 'step' || style === 'area');
  const candles = $derived(!closeOnly && style !== 'bar');
  // Only the drawing, snapping and extrema use synthetic prices.
  const plotted = $derived(style === 'heikin' ? data?.bars.map((b) => ({ ...b, ...b.heikinAshi })) ?? [] : data?.bars ?? []);
  const BAR: Record<Interval, string> = { day: '일봉', week: '주봉', month: '월봉', year: '연봉' };
  const korea = $derived(COLORS[theme.now]);
  const usa = $derived({ ...korea, up: theme.now === 'dark' ? '#34d399' : '#047857', down: korea.up, upLabel: '#047857', downLabel: korea.upLabel });
  const colors = $derived(store.settings.palette === 'us' ? usa : korea);
  const PROVIDER: Record<string, string> = { toss: '토스증권', kis: '한국투자증권', mock: '모의 자료' };

  let host: HTMLDivElement;
  let chart: IChartApi | undefined;
  let prices: ISeriesApi<'Candlestick' | 'Bar' | 'Area' | 'Line'>;
  let volume: ISeriesApi<'Histogram'>;
  let drawn: ISeriesApi<SeriesType>[] = []; // of the indicators
  let averageLine: IPriceLine | undefined;
  const extremes = new Extremes();
  let studies = $state<Studies>();
  let infoOpen = $state(true);
  let infoHeight = $state(0);
  let narrow = $state(false);
  let narrowBrief = $state(true);
  const brief = $derived(narrow ? narrowBrief : store.settings.brief);
  let paneHeight = $state(0);
  // The panes under the prices: of the volume, then one per indicator. And how high the user made them.
  let own = $state.raw<{ key: string; top: number; height: number }[]>([]);
  const volumeHeight = $derived(own[0]?.height);
  const stretch = new Map<string, number>();
  let ready = $state(false);
  let hovered = $state<number | null>(null);
  // The chart opens under a mouse that just clicked a name. Until it really
  // moves, that is not a wish to read some past day.
  let cursorSource: 'idle' | 'pointer' | 'keyboard' = 'idle';
  // Behind another tab the chart has no width, and a range set then is lost.
  let rangeDue = false;

  // Measuring: two bars chosen on the chart, and what the backend says happened between them.
  let tool = $state<'measure' | Kind | null>(null);
  const measuring = $derived(tool === 'measure');
  const tools = [
    { id: 'trend', name: '추세선 긋기' },
    { id: 'horizontal', name: '수평선 긋기' },
    { id: 'measure', name: '구간 재기' }
  ] as const;
  let ends = $state.raw<number[]>([]);
  let measured = $state.raw<{ view: Comparison | null; error: string } | null>(null);
  const mark = new SpanMark();

  // The user's lines. `first` is where a new trend line starts, `pointer` where it would end now.
  const marks = new LineMarks();
  let selected = $state('');
  let listing = $state(false);
  let first = $state.raw<Point | null>(null);
  let pointer = $state.raw<Point | null>(null);
  let drag = $state.raw<{ line: ChartLine; part: Part; from: { i: number; y: number }; now: ChartLine } | null>(null);

  const index = $derived(data ? Math.min(hovered ?? Infinity, data.bars.length - 1) : -1);
  const latest = $derived(data?.bars.at(-1));
  const bar = $derived(data?.bars[index]);
  const price = (v: string | null | undefined, signed = false) => native(v, data?.currency ?? 'KRW', signed);
  // A hidden holding is still held, unless it was sold since.
  const owned = $derived(portfolio.data ? [...portfolio.data.holdings, ...portfolio.data.hidden.holdings.filter((h) => h.quantity !== '0')] : []);
  const held = $derived(data && owned.find((h) => h.market === data.market && h.code === data.code));

  type Row = { study: Study; def: NonNullable<ReturnType<typeof defOf>>; lines: Chart['indicators'][number]['lines'] };
  /** The indicators there are numbers for: a new one appears when its answer comes. */
  const rows = $derived(
    store.settings.studies.flatMap((study): Row[] => {
      const def = defOf(store.catalog, study.key);
      const lines = def === VOLUME ? data && [{ id: 'value', offset: 0, values: data.bars.map((b) => b.volume) }] : data?.indicators.find((x) => x.key === study.key)?.lines;
      return def && lines ? [{ study, def, lines }] : [];
    })
  );
  const shown = $derived(rows.filter((r) => !r.study.hidden));
  const volumeOn = $derived(!store.settings.studies.find((s) => s.key === VOLUME.id)?.hidden); // known before the catalogue is

  const show = (def: Row['def'], v: string | null | undefined) =>
    def.pane === 'price' || def.id === 'atr' ? price(v) : def === VOLUME || def.pane === 'volume' || def.id === 'obv' ? krw(v) : num(v);
  function ink(c: ReturnType<typeof lineLook>['color']) {
    if (typeof c === 'object') return c[theme.now];
    if (typeof c === 'number') return colors.lines[c]!;
    return c === 'neutral' ? colors.volume : colors[c];
  }
  /** Bars take the colours of up and down: the volume by its candle, the others by their sign. */
  const tint = (v: number) => (v === 0 ? colors.volume : v < 0 ? colors.down : colors.up) + '88';

  /** An unfinished bar has no value yet; the previous one is shown, and `before` says so. */
  function valueAt(line: Row['lines'][number]) {
    const before = line.offset === 0 && !!bar && !bar.finished && line.values[index] == null;
    return { value: line.values[index - line.offset - (before ? 1 : 0)], before };
  }

  onMount(() => {
    chart = createChart(host, {
      autoSize: true,
      timeScale: { minBarSpacing: 0.05, lockVisibleTimeRangeOnResize: true }, // also when the axis beside it gets wider
      layout: { background: { color: 'transparent' }, attributionLogo: true },
      grid: { vertLines: { visible: false } },
      crosshair: { mode: 0, vertLine: { style: LineStyle.Dashed }, horzLine: { style: LineStyle.Dashed } },
      rightPriceScale: { scaleMargins: { top: 0.14, bottom: 0.14 }, entireTextOnly: true },
      localization: { locale: 'ko-KR', dateFormat: 'yyyy-MM-dd' }
    });
    switchSeries();
    let frameId = 0;
    // Replacing indicator series emits transient ranges. Read the settled viewport once per frame.
    chart.timeScale().subscribeVisibleLogicalRangeChange(() => {
      if (!frameId) frameId = requestAnimationFrame(updateRange);
    });
    function updateRange() {
      frameId = 0;
      const range = chart!.timeScale().getVisibleLogicalRange();
      markExtremes(range);
      matchSpan(range);
      if (!range || rangeDue || !host.clientWidth || store.error || drag || tool || !data || store.busy) return;
      const visible = Math.ceil(range.to - range.from);
      const cached = data.bars.length < data.totalBars;
      if ((cached && range.from < Math.min(24, visible / 8)) || range.from < -1 || (!span && range.from < 5)) {
        store.older(Math.max(48, Math.ceil(visible / 2)) + Math.max(0, -Math.floor(range.from)));
      }
    }
    volume = chart.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, priceLineVisible: false, lastValueVisible: false }, 1);
    chart.panes()[0]!.setStretchFactor(4);

    chart.subscribeCrosshairMove((e) => {
      // A repaint can replay the last pointer coordinate after a key press.
      if (cursorSource === 'keyboard') return;
      if (e.sourceEvent && cursorSource === 'idle') {
        chart!.clearCrosshairPosition();
        return;
      }
      const i = e.logical;
      hovered = i != null && i >= 0 && i < (data?.bars.length ?? 0) ? i : null;
    });
    const onScreen = new ResizeObserver(() => {
      if (host.clientWidth) {
        store.width = host.clientWidth;
        narrow = host.clientWidth < 480;
        if (store.security && !store.data && !store.busy && !store.error) store.select(store.security);
        return showRecent();
      }
      leave();
    });
    onScreen.observe(host);
    ready = true;
    store.loadCatalog();
    portfolio.open(); // for the average price
    return () => {
      cancelAnimationFrame(frameId);
      onScreen.disconnect();
      paneSizes?.disconnect();
      chart?.remove();
    };
  });

  function switchSeries() {
    const previous = prices;
    prices = candles ? chart!.addSeries(CandlestickSeries, { title: style === 'heikin' ? 'HA' : '' })
      : style === 'bar' ? chart!.addSeries(BarSeries)
      : style === 'area' ? chart!.addSeries(AreaSeries, { lineWidth: 2, relativeGradient: true })
      : chart!.addSeries(LineSeries, { lineWidth: 2, lineType: style === 'step' ? LineType.WithSteps : LineType.Simple });
    // Keep the price pane in place even when it has no studies.
    if (previous) {
      previous.detachPrimitive(mark);
      previous.detachPrimitive(marks);
      previous.detachPrimitive(extremes);
      chart!.removeSeries(previous);
      prices.setSeriesOrder(0);
      averageLine = undefined;
    }
    prices.attachPrimitive(extremes);
    prices.attachPrimitive(mark);
    prices.attachPrimitive(marks);
  }

  // Numbers here only place pixels. Every figure shown as text below comes from
  // the backend's decimal strings.
  function draw(d: Chart | null, reset: boolean) {
    if (reset) {
      hovered = measured = null;
      ends = [];
      first = pointer = drag = null;
      selected = '';
      cursorSource = 'idle';
    }
    const bars = plotted;
    const currency = d?.currency ?? 'KRW';
    prices.applyOptions({ priceFormat: { type: 'custom', minMove: currency === 'USD' ? 0.01 : 1, formatter: (p: number) => native(String(p), currency) } });
    prices.setData(closeOnly
      ? bars.map((b) => ({ time: b.date, value: +b.close }))
      : bars.map((b) => ({ time: b.date, open: +b.open, high: +b.high, low: +b.low, close: +b.close })));
    if (!reset) return;
    rangeDue = bars.length > 0;
    showRecent();
  }

  // Apart from draw(), so that changing the theme leaves the dates in view alone.
  function paint() {
    const { up, down, upLabel, downLabel, accent } = colors;
    chart!.applyOptions(frame(theme.now));
    const last = plotted.at(-1);
    const priceLineColor = last && +last.close < +last.open ? downLabel : upLabel;
    if (candles) prices.applyOptions({ upColor: style === 'candle' ? 'transparent' : up, borderUpColor: up, wickUpColor: up, downColor: down, borderDownColor: down, wickDownColor: down, priceLineColor });
    else if (style === 'bar') prices.applyOptions({ upColor: up, downColor: down, priceLineColor });
    else if (style === 'area') prices.applyOptions({ lineColor: accent, topColor: accent + '55', bottomColor: accent + '00' });
    else prices.applyOptions({ color: accent });
    volume.setData(plotted.map((b) => ({ time: b.date, value: +b.volume, color: tint(+b.close - +b.open) })));
    if (averageLine) prices.removePriceLine(averageLine);
    averageLine = held ? prices.createPriceLine({ price: +held.avgPrice, color: colors.line, lineWidth: 1, lineStyle: LineStyle.LargeDashed, axisLabelVisible: true, title: '평균단가' }) : undefined;
    markExtremes(chart!.timeScale().getVisibleLogicalRange(), true);
  }

  // The highest and lowest price in view, named where they are.
  let marked = '';
  function markExtremes(range: LogicalRange | null, repaint = false) {
    const bars = plotted;
    const top = closeOnly ? 'close' : 'high';
    const bottom = closeOnly ? 'close' : 'low';
    let [high, low] = [-1, -1];
    if (range) {
      for (let i = Math.max(0, Math.ceil(range.from)); i <= Math.min(bars.length - 1, Math.floor(range.to)); i++) {
        if (high < 0 || +bars[i]![top] > +bars[high]![top]) high = i;
        if (low < 0 || +bars[i]![bottom] < +bars[low]![bottom]) low = i;
      }
    }
    const key = `${data?.barSetId} ${data?.interval} ${high} ${low}`;
    if (key === marked && !repaint) return;
    marked = key;
    extremes.set(high < 0 ? [] : [
      { index: high, value: +bars[high]![top], text: `최고 ${price(bars[high]![top])}` },
      { index: low, value: +bars[low]![bottom], text: `최저 ${price(bars[low]![bottom])}` }
    ], colors);
  }

  let paneSizes: ResizeObserver | undefined;
  function drawStudies(rows: Row[], bars: Chart['bars'], future: string[]) {
    const panes = chart!.panes();
    // Read without following it: what is drawn here moves the panes, and would be drawn again on every frame.
    untrack(() => own).forEach(({ key }, i) => panes[i + 1] && stretch.set(key, panes[i + 1]!.getStretchFactor()));
    for (const s of drawn) chart!.removeSeries(s); // an emptied pane goes with its last series
    drawn = [];
    const times = [...bars.map((b) => b.date), ...future];
    const keys = [VOLUME.id]; // each in the pane after its place here
    for (const { study, def, lines } of rows) {
      if (def === VOLUME) continue; // painted with the prices
      if (def.pane === 'own') keys.push(study.key);
      const pane = def.pane === 'price' ? 0 : def.pane === 'volume' ? 1 : keys.length;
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
        const points = values.map((value, j) => (value === null ? { time: times[j]! } : { time: times[j]!, value, ...(kind === 'histogram' && { color: tint(value) }) }));
        const series =
          kind === 'histogram'
            ? chart!.addSeries(HistogramSeries, common, pane)
            : chart!.addSeries(
                LineSeries,
                {
                  ...common,
                  lineStyle: DASHES[look.dash].style,
                  lineWidth: look.width,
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
      if (a && b) {
        const tint = ink(def.group === 'band' ? lineLook(def, study, 0).color : 'neutral');
        made[0]!.attachPrimitive(new Fill(a, b, tint + (def.id === 'bb' ? '0f' : '1f')));
      }
    }
    const now = chart!.panes();
    keys.forEach((key, i) => now[i + 1]?.setStretchFactor(stretch.get(key) ?? (key === VOLUME.id ? 0.8 : 1.2)));
    // Each pane is named where it is, also after a drag of the line between two.
    const place = () => {
      paneHeight = chart!.panes()[0]!.getHeight();
      const from = host.getBoundingClientRect().top;
      const elements = chart!.panes().map((p) => p.getHTMLElement());
      own = keys.map((key, i) => {
        const box = elements[i + 1]?.getBoundingClientRect();
        return { key, top: (box?.top ?? from) - from, height: box?.height ?? 0 };
      });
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

  // Leave room for the high marker without moving the canvas or rescaling on every hover.
  $effect(() => {
    if (!ready || !paneHeight || hovered !== null || drag || tool) return;
    const top = infoOpen ? Math.min(narrow ? 0.52 : 0.44, Math.max(0.14, (infoHeight + 44) / paneHeight)) : 0.14;
    // The volume stands on the floor, under its name. The prices come last, for a later pane starts with the margins set last.
    const panes = chart!.panes();
    for (let i = panes.length - 1; i >= 0; i--) {
      chart!.priceScale('right', i).applyOptions({ scaleMargins: i === 1 && volumeOn ? { top: Math.min(0.5, 27 / (volumeHeight || 1)), bottom: 0 } : { top, bottom: 0.12 } });
    }
  });

  // Match against the newest bar so resizing and prepending don't change the selected dates.
  let span = $state('');
  let requested = { name: '', count: 0, ahead: 0, all: 0 }; // count: of all its bars, those that were here
  function matchSpan(range: LogicalRange | null) {
    if (!range || !data || rangeDue) return;
    const n = data.bars.length;
    const { name, count, ahead } = requested;
    const slack = Math.max(1, (count + ahead) * 0.03);
    span = Math.abs(range.from - (n - count)) <= slack && Math.abs(range.to - (n + ahead)) <= slack ? name : '';
  }

  const chosen: Partial<Record<Interval, string>> = {}; // kept for the next security
  function chooseSpan(choice: [string, number]) {
    if (!data) return;
    chosen[data.interval] = choice[0];
    view(choice); // what there is, at once
    const need = requested.all - data.bars.length;
    if (need > 0) store.older(need + (choice[1] === Infinity ? 0 : 32));
  }

  function view([name, count]: [string, number]) {
    const n = data?.bars.length ?? 0;
    const ahead = Math.max(3, Math.min(26, data?.futureDates.length ?? 0));
    requested = { name, count: Math.min(n, count), ahead, all: Math.min(count, data?.totalBars ?? 0) };
    span = name;
    if (n) chart!.timeScale().setVisibleLogicalRange({ from: n - requested.count, to: n + ahead });
  }

  function showRecent() {
    if (!rangeDue || !data || !host.clientWidth) return;
    // The chart sizes itself in its own observer; the next frame is after it.
    requestAnimationFrame(() => {
      if (!rangeDue || !data?.bars.length || !host?.clientWidth) return;
      rangeDue = false;
      const spans = SPANS[data.interval];
      chooseSpan(spans.find(([name]) => name === chosen[data!.interval]) ?? spans[1]!);
    });
  }

  // New numbers for the same bars, as after adding an indicator, must not move the view.
  let previous: Chart | null = null;
  let currentStyle: typeof style | undefined;
  $effect(() => {
    if (!ready) return;
    const changed = data?.barSetId !== previous?.barSetId || data?.interval !== previous?.interval || data?.bars.length !== previous?.bars.length;
    if (!changed && currentStyle === style) return;
    if (currentStyle && currentStyle !== style) switchSeries();
    currentStyle = style;
    // Re-anchor by trading date. The first weekly or monthly bar may have been partial.
    const added = data && previous && data.code === previous.code && data.market === previous.market &&
      data.interval === previous.interval && data.bars.length > previous.bars.length
      ? data.bars.findIndex((b) => b.through === previous!.bars[0]?.through) : -1;
    const range = added > 0 && chart!.timeScale().getVisibleLogicalRange();
    draw(data, changed && !range);
    if (range) {
      chart!.timeScale().setVisibleLogicalRange({ from: range.from + added, to: range.to + added });
      if (hovered !== null) hovered += added;
      ends = ends.map((i) => i + added);
    }
    previous = data;
  });
  // Shows the rest of a span once it is here, and asks again where the store was busy with something else.
  $effect(() => {
    if (!data || store.busy || store.error) return;
    untrack(() => {
      const { name, count, all } = requested;
      if (!rangeDue && span === name && count < all) chooseSpan([name, all]);
    });
  });
  $effect(() => {
    if (ready) drawStudies(shown, data?.bars ?? [], data?.futureDates ?? []);
  });
  $effect(() => {
    if (ready) paint();
  });
  $effect(() => {
    if (!ready) return;
    volume.applyOptions({ visible: volumeOn });
    chart!.panes()[1]!.setVisible(volumeOn || shown.some((r) => r.def.pane === 'volume')); // its average can stay alone
  });
  $effect(() => {
    if (!ready) return;
    chart!.priceScale('right', 0).applyOptions({ mode: store.settings.log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal });
    // The library also keeps this as the default for panes made later, so the last word must be the plain scale.
    chart!.priceScale('right', 1).applyOptions({ mode: PriceScaleMode.Normal });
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
  let pressed = { x: 0, y: 0, on: '' }; // on: the line there
  function clicked(e: MouseEvent) {
    const [x, y] = inside(e);
    const dragged = Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 4;
    if (dragged || x > chart!.timeScale().width()) return;
    if (measuring) {
      const i = chart!.timeScale().coordinateToLogical(x);
      if (i !== null) pick(i);
    } else if (tool) put(spot(x, y));
    else selected = pressed.on;
  }
  function use(next: typeof tool) {
    tool = tool === next ? null : next;
    ends = [];
    measured = first = pointer = null;
    selected = '';
  }

  const inside = (e: MouseEvent): [number, number] => {
    const box = host.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };
  const NEAR = 8;
  /** Snap to the nearest price visible in this style. */
  function spot(x: number, y: number): Point | null {
    const i = chart!.timeScale().coordinateToLogical(x);
    const at = prices.coordinateToPrice(y);
    if (i === null || at === null || !data || y > chart!.panes()[0]!.getHeight() || x > chart!.timeScale().width()) return null;
    const bar = plotted[Math.max(0, Math.min(plotted.length - 1, i))]!;
    let [best, far] = [at.toFixed(data.currency === 'USD' ? 2 : 0), NEAR];
    for (const v of closeOnly ? [bar.close] : [bar.close, bar.high, bar.low, bar.open]) {
      const d = Math.abs((prices.priceToCoordinate(+v) ?? Infinity) - y);
      if (d < far) [best, far] = [v, d];
    }
    return +best > 0 ? { date: bar.date, price: best } : null;
  }

  /** Takes a point for the line being drawn, and saves the line once it has them all. */
  async function put(p: Point | null) {
    if (!p || tool === 'measure' || !tool) return;
    if (tool === 'trend' && !first) return void (first = p);
    if (first?.date === p.date) return;
    const points = first ? [first, p].sort((a, b) => a.date.localeCompare(b.date)) : [p];
    const [kind, count] = [tool, store.lines.length];
    use(null);
    if (await store.saveLine({ kind, points })) selected = store.lines[count]?.id ?? '';
  }

  function press(e: PointerEvent) {
    cursorSource = 'pointer';
    pressed = { x: e.clientX, y: e.clientY, on: '' };
    if (tool || e.button) return;
    const [x, y] = inside(e);
    const on = marks.hit(x, y);
    const line = on && store.lines.find((l) => l.id === on.id);
    if (!on || !line?.id || x > chart!.timeScale().width()) return;
    // The line moves, not the chart under it.
    chart!.applyOptions({ handleScroll: false });
    host.setPointerCapture(e.pointerId);
    pressed.on = line.id;
    // Chosen only when let go: that opens the strip above, which would shift the chart under the pointer.
    drag = { line, part: on.part, from: { i: chart!.timeScale().coordinateToLogical(x) ?? 0, y }, now: line };
  }
  function move(e: PointerEvent) {
    const [x, y] = inside(e);
    if (tool && !measuring) pointer = spot(x, y);
    if (!drag || (drag.now === drag.line && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) <= 4)) return;
    const now = { ...drag.line, points: dragged(drag, x, y) };
    drag = { ...drag, now };
  }
  function dragged({ line, part, from }: NonNullable<typeof drag>, x: number, y: number): Point[] {
    const p = spot(x, y);
    if (!p || !data) return drag!.now.points;
    if (line.kind === 'horizontal') return [p];
    const [a, b] = line.points as [Point, Point];
    if (part === 'a') return p.date < b.date ? [p, b] : drag!.now.points;
    if (part === 'b') return p.date > a.date ? [a, p] : drag!.now.points;
    // As a whole: by as many bars and pixels as the pointer went, and no further than the bars go.
    const places = line.points.map((q) => placeOf(data.bars, q.date, data.interval));
    const wish = (chart!.timeScale().coordinateToLogical(x) ?? from.i) - from.i;
    const by = places[0]! < 0 ? 0 : Math.max(-places[0]!, Math.min(data.bars.length - 1 - places[1]!, wish));
    const digits = data.currency === 'USD' ? 2 : 0;
    const next = line.points.map((q, i) => {
      const to = prices.coordinateToPrice((prices.priceToCoordinate(+q.price) ?? 0) + y - from.y) ?? +q.price;
      return { date: by ? data.bars[places[i]! + by]!.date : q.date, price: to.toFixed(digits) };
    });
    return next.every((q) => +q.price > 0) ? next : drag!.now.points;
  }
  function release(save: boolean) {
    if (!drag) return;
    const { line, now } = drag;
    drag = null;
    chart!.applyOptions({ handleScroll: true });
    selected = line.id;
    if (save && now !== line) store.saveLine(now);
  }

  const place = ({ id, kind, points }: ChartLine): Placed => ({
    id,
    kind,
    at: points.map((p) => [placeOf(data!.bars, p.date, data!.interval), +p.price]),
    label: price(points[0]!.price)
  });
  $effect(() => {
    if (!ready) return;
    const lines = data ? store.lines.map((l) => place(drag?.line.id === l.id ? drag.now : l)) : [];
    if (data && first && pointer && pointer.date !== first.date) lines.push(place({ id: 'new', kind: 'trend', points: [first, pointer].sort((a, b) => a.date.localeCompare(b.date)) }));
    if (data && tool === 'horizontal' && pointer) lines.push(place({ id: 'new', kind: 'horizontal', points: [pointer] }));
    marks.set(lines, first ? 'new' : (drag?.line.id ?? selected), { line: colors.line, back: colors.back }, !tool);
  });
  $effect(() => {
    if (!ready) return;
    const [a, b = hovered ?? a] = ends;
    mark.set(measuring && a !== undefined ? [a, b!] : null, colors.line);
  });

  function step(e: KeyboardEvent) {
    if (e.key === 'Escape' && (tool || drag || selected)) {
      e.preventDefault();
      if (drag) release(false);
      else if (tool) use(null);
      else selected = '';
      return;
    }
    if (tool && e.key === 'Enter' && bar) {
      e.preventDefault();
      if (measuring) pick(index);
      else put({ date: bar.date, price: plotted[index]!.close });
      return;
    }
    const line = store.lines.find((l) => l.id === selected);
    if (line?.id && !drag && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault();
      listing = true; // where it can be undone
      store.removeLine(line);
      return;
    }
    const last = (data?.bars.length ?? 0) - 1;
    if (!data || last < 0) return;
    const to = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    cursorSource = 'keyboard';
    pointer = null;
    const i = Math.max(0, Math.min(last, to));
    const range = chart!.timeScale().getVisibleLogicalRange();
    if (range && (i < range.from || i > range.to)) {
      const half = (range.to - range.from) / 2;
      chart!.timeScale().setVisibleLogicalRange({ from: i - half, to: i + half });
    }
    const target = plotted[i]!;
    chart!.setCrosshairPosition(+target.close, target.date, prices);
    hovered = i;
  }

  function toggleLines() {
    const wasOpen = !tool && listing;
    use(null);
    listing = !wasOpen;
  }

  // Keep the list open after deselecting a line, including for undo.
  $effect(() => {
    if (selected) listing = true;
  });
  /** Escape also ends the full view, when nothing nearer took it. */
  function escape(e: KeyboardEvent) {
    if (e.key !== 'Escape' || e.defaultPrevented || !store.maximized || document.querySelector('[popover]:popover-open')) return;
    if (!(e.target as HTMLElement).closest?.('input, select, textarea, dialog')) onmaximize();
  }

  function leave() {
    cursorSource = 'idle';
    chart?.clearCrosshairPosition();
    hovered = null;
  }
</script>

<svelte:window onkeydown={escape} />

{#snippet sample(def: Row['def'], study: Study, i: number)}
  {const look = $derived(lineLook(def, study, i))}
  <svg width="16" height="8" aria-hidden="true"
    >{#if def.lines[i]!.kind === 'histogram'}<rect x="3" width="4" height="8" fill={colors.up} /><rect x="9" width="4" height="8" fill={colors.down} />{:else if def.lines[i]!.kind === 'dots'}<circle cx="8" cy="4" r="2" fill={ink(look.color)} />{:else}<line x1="0" y1="4" x2="16" y2="4" stroke={ink(look.color)} stroke-width={look.width} stroke-dasharray={DASHES[look.dash].dash} />{/if}</svg
  >
{/snippet}

{#snippet legend({ study, def, lines }: Row, low = false)}
  {const empty = $derived(lines.every((l) => l.values.every((v) => v == null)))}
  <span class="flex flex-wrap items-center gap-x-1.5 whitespace-nowrap tabular-nums {study.hidden ? 'opacity-55' : ''}" data-testid="study-{study.key}">
    <button class="min-h-6 rounded text-muted-foreground underline-offset-3 hover:text-foreground hover:underline" title="{def.name} 설정" onclick={() => studies?.open(study.key)}>{label(def, study.key)}</button>
    {#if study.hidden}
      <span class="text-muted-foreground">숨김</span>
    {:else if def.pane === 'own' ? low && lines.length > 1 && !empty : brief}
      {#each lines as line, i (line.id)}{#if def.group !== 'band' || i === 0}{@render sample(def, study, i)}{/if}{/each}
    {:else if empty}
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

{#snippet minutes(extra: string)}
  <!-- Without a value while the bars are longer, so that any unit can be chosen, the last one too. -->
  <Dropdown label="{unit}분" class="min-h-8 text-[13px] text-muted-foreground {intraday ? 'bg-muted font-semibold text-foreground' : ''} {extra}" options={UNITS} value={store.settings.minutes} onchange={(minutes) => store.set({ minutes })} />
{/snippet}
{#snippet intervals()}
  <div class="flex" role="group" aria-label="봉 주기">
    {#each INTERVALS as choice (choice.id)}
      {const on = $derived(!intraday && store.settings.interval === choice.id)}
      <button class="btn size-8 px-0 text-muted-foreground @max-[22rem]:w-7 aria-pressed:bg-muted aria-pressed:font-semibold aria-pressed:text-foreground"
        title={BAR[choice.id]} aria-pressed={on}
        tabindex={on || (intraday && choice.id === 'day') ? 0 : -1} onkeydown={(e) => moveChoice(e, 'horizontal')}
        onclick={() => {
          if (on) return;
          unitBefore = unit;
          store.set({ interval: choice.id, minutes: undefined });
        }}>{choice.label}</button>
    {/each}
  </div>
{/snippet}

<div class="chart-panel @container flex h-full flex-col overflow-y-auto bg-surface text-[13px] text-foreground" style:--color-up={colors.up} style:--color-down={colors.down}>
  {#if store.security}
    <header class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-2 py-2 @max-[22rem]:px-1 @lg:px-4">
      <div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 @max-4xl:basis-full">
        <h3 class="flex min-w-0 items-baseline gap-1.5" data-testid="chart-title">
          <span class="truncate text-base font-semibold tracking-tight" title={store.security.name}>{store.security.name}</span>
          <span class="shrink-0 text-xs text-muted-foreground">{store.security.code}<span class="sr-only"> · {intraday ? `${unit}분봉` : BAR[data?.interval ?? store.settings.interval]}</span></span>
          {#if data && portfolio.data}
            <NoteEditor chart={data} name={store.security.name} api={store.api} store={portfolio} />
          {/if}
        </h3>
        {#if intraday}
          <div class="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground tabular-nums" data-testid="trade">
            {live?.status}
            {#if live?.trade}
              <span class="text-base font-semibold tracking-tight text-foreground">{money(live.trade.price, store.security.market === 'KR' ? 'KRW' : 'USD')}</span>
              {clock(live.trade.at)}{#if store.security.market === 'US'}<span class="@max-md:hidden">· 뉴욕 {clock(live.trade.at, 'America/New_York')}</span>{/if}
            {/if}
          </div>
        {:else if data && latest}
          <div class="flex flex-wrap items-baseline gap-x-2 text-xs tabular-nums" data-testid="chart-latest" title="{latest.through} · {BAR[data.interval]} · 직전 봉 종가 대비">
            <span class="text-muted-foreground">{latest.finished ? '종가' : '미완성 봉'}</span>
            <span class="text-base font-semibold tracking-tight">{price(latest.close)}{UNIT[data.currency]}</span>
            {#if latest.changeRatePct != null}<span class="font-medium {signClass(latest.change)}">{price(latest.change, true)} ({pct(latest.changeRatePct, true)})</span>{/if}
          </div>
        {/if}
      </div>
      <div class="flex flex-wrap items-center gap-0.5 @max-4xl:w-full @max-xl:gap-0" role="toolbar" aria-label="차트 도구">
          {@render minutes('hidden @xl:inline-flex')}
          {@render intervals()}
          <span class="mx-1 h-4 w-px bg-border @max-xl:w-0 @max-xl:mx-0" aria-hidden="true"></span>
          <Dropdown
            label="차트 유형"
            disabled={!data || intraday}
            class="min-h-8 @max-[43rem]:[&>span]:sr-only @max-xl:gap-0.5 @max-xl:px-1 @max-[22rem]:px-0.5 @max-[22rem]:[&>svg:last-child]:hidden"
            icon={STYLES[style].icon}
            options={types.map((id) => ({ id, label: STYLES[id].label, disabled: id === 'heikin' && missingHA }))}
            value={style}
            onchange={(key) => store.set({ style: key })}
          >
            {#snippet option(key)}
              <StylePreview type={key} />
              <span class="flex min-w-0 flex-col gap-0.5 py-0.5">
                <span class="font-medium">{STYLES[key].label}</span>
                <span class="font-normal text-muted-foreground">{key === 'heikin' && missingHA ? '백엔드를 업데이트하면 사용할 수 있습니다' : STYLES[key].detail}</span>
              </span>
            {/snippet}
          </Dropdown>
          <Dropdown label="상승·하락 색상" class="min-h-8 @max-xl:gap-0.5 @max-xl:px-1 @max-[22rem]:px-0.5 @max-[22rem]:[&>svg:last-child]:hidden" options={palettes} value={store.settings.palette} onchange={(palette) => store.set({ palette })}>
            {#snippet option(key)}
              {const palette = $derived(key === 'kr' ? korea : usa)}
              <span class="flex items-center gap-1" aria-hidden="true">
                <span class="h-3.5 w-1 rounded-xs" style:background={palette.up}></span>
                <span class="h-2.5 w-1 rounded-xs" style:background={palette.down}></span>
              </span>
              <span>{key === 'kr' ? '한국식' : '미국식'}</span>
              <span class="text-muted-foreground">{key === 'kr' ? '상승 빨강 · 하락 파랑' : '상승 초록 · 하락 빨강'}</span>
            {/snippet}
          </Dropdown>
          <span class="mx-1 h-4 w-px bg-border @max-xl:w-0 @max-xl:mx-0 @max-4xl:ml-auto" aria-hidden="true"></span>
          <Studies bind:this={studies} {store} {sample} disabled={!data} />
          <ChartMenu label="그리기" disabled={!data || intraday} icon={tool ?? 'edit'} active={!!tool || (listing && !!store.lines.length)}>
            {#snippet children(close)}
              {#each tools as item (item.id)}
                <button
                  class="flex min-h-9 w-full min-w-40 items-center gap-2.5 rounded-md px-2.5 hover:bg-muted aria-pressed:bg-selected"
                  aria-pressed={tool === item.id}
                  onkeydown={(e) => moveChoice(e, 'vertical')}
                  onclick={() => { close(); use(item.id); host.focus({ preventScroll: true }); }}
                >
                  <Icon name={item.id} size={15} />{item.name}
                  {#if tool === item.id}<Icon name="check" size={14} class="ml-auto" />{/if}
                </button>
              {/each}
              {#if store.lines.length}
                <hr class="my-1 border-border" />
                <button
                  class="flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 hover:bg-muted aria-expanded:bg-selected"
                  aria-expanded={!tool && listing} aria-label="선 목록 {store.lines.length}개"
                  onkeydown={(e) => moveChoice(e, 'vertical')}
                  onclick={() => { close(); toggleLines(); }}
                >
                  <Icon name="list" size={15} />선 목록
                  <span class="ml-auto text-xs text-muted-foreground tabular-nums">{store.lines.length}</span>
                </button>
              {/if}
            {/snippet}
          </ChartMenu>
        <button class="btn size-8 px-0 text-muted-foreground @max-[22rem]:w-7" aria-label={store.busy ? '받는 중…' : '시세 새로 받기'} title="시세 새로 받기"
          onclick={() => store.refresh()} disabled={store.busy || intraday}><Icon name="refresh" size={15} class={store.busy ? 'motion-safe:animate-spin' : ''} /></button>
          <button class="btn size-8 px-0 text-muted-foreground max-sm:hidden" aria-pressed={store.maximized} aria-label="차트 크게 보기" title={store.maximized ? '원래 크기로' : '차트 크게 보기'} onclick={onmaximize}>
            <Icon name={store.maximized ? 'shrink' : 'expand'} />
          </button>
      </div>
    </header>
  {/if}
  {#if store.error}
    <p role="alert" class="px-4 pt-1 text-danger">일봉을 읽지 못했습니다: {store.error}</p>
  {/if}

  <div class="relative min-h-60 min-w-0 flex-1 @lg:min-h-48">
  <div class="absolute inset-0" inert={intraday && !!store.security}>
    <div class="pointer-events-none absolute inset-x-2 top-2 z-20 flex flex-col items-end gap-1 text-xs text-foreground">
      {#if data && tool}
        <div class="flex max-w-full items-center gap-2 rounded-md border border-border bg-popover py-1 pr-1 pl-3 shadow-md" role="status" data-testid={measuring ? 'measure' : 'drawing'}>
          {#if !measuring}
            <span class="break-keep">
              {#if first}
                {first.date} · {price(first.price)}부터입니다. 끝 점을 누르세요.
              {:else}
                {tool === 'horizontal' ? '선을 그을 가격' : '시작 점'}을 누르세요.
                <span class="text-muted-foreground @max-4xl:hidden">가까운 {closeOnly ? '종가' : '시가·고가·저가·종가'}에 맞춥니다.</span>
              {/if}
              <span class="text-muted-foreground">← → 이동 · Enter 종가 선택</span>
            </span>
          {:else if measured?.error}
            <span class="flex-1 text-danger">재지 못했습니다: {measured.error}</span>
          {:else if measured?.view}
            {const { from, to } = $derived(measured.view)}
            {const m = $derived(measured.view.items[0]!)}
            <dl class="flex min-w-0 flex-wrap gap-x-4 gap-y-1 tabular-nums [&_dd]:text-foreground [&_dt]:text-muted-foreground [&>div]:flex [&>div]:flex-wrap [&>div]:gap-x-1.5">
              <div><dt class="sr-only">기간</dt><dd>{from} ~ {to}</dd><dd class="text-muted-foreground!">{m.days}거래일{data.bars[ends[1]!]?.finished === false ? ' · 미완성 봉 제외' : ''}</dd></div>
              <div><dt>수익률</dt><dd><span class="font-medium {signClass(m.returnPct)}">{pct(m.returnPct, true)}</span></dd><dd class="text-muted-foreground!">{price(m.startClose)} → {price(m.endClose)}</dd></div>
              <div><dt>최대 낙폭</dt><dd>{pct(m.maxDrawdownPct)}</dd>{#if m.peakDate}<dd class="text-muted-foreground!">{m.peakDate} → {m.troughDate}</dd>{/if}</div>
              <div><dt>변동성(연)</dt><dd>{m.volatilityPct == null ? '20거래일 미만' : pct(m.volatilityPct)}</dd></div>
            </dl>
          {:else}
            <span class="break-keep">
              {#if ends.length === 2}재는 중…{:else if ends.length}<span class="text-foreground">{data.bars[ends[0]!]?.through}</span> 종가부터입니다. 끝 봉을 누르세요.{:else}시작 봉을 누르세요. <span class="text-muted-foreground">← → 이동 · Enter 선택</span>{/if}
            </span>
          {/if}
          <button class="btn pointer-events-auto min-h-6 px-1" aria-label={measuring ? '구간 재기 끝내기' : '선 긋기 끝내기'} title="끝내기 (Esc)" onclick={() => use(null)}><Icon name="close" size={14} /></button>
        </div>
      {:else if data && listing && (store.lines.length || store.before)}
        <Lines {store} bind:selected {price} onclose={() => ((listing = false), (selected = ''), (store.before = null), host.focus())} />
      {/if}
      {#if data && store.lineError}<p role="alert" class="rounded-md border border-border bg-popover px-3 py-2 text-danger shadow-md">선을 처리하지 못했습니다: {store.lineError}</p>{/if}
    </div>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      bind:this={host}
      class="h-full focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring {data ? '' : 'pointer-events-none opacity-0'}"
      role="group"
      aria-label="{store.security?.name ?? ''} {BAR[data?.interval ?? store.settings.interval]} {STYLES[style].label} 차트. 왼쪽 · 오른쪽 화살표로 날짜를 옮깁니다."
      tabindex={data ? 0 : -1}
      onpointermovecapture={(e) => { if (e.movementX || e.movementY) cursorSource = 'pointer'; }}
      onpointerdowncapture={press}
      onpointermove={move}
      onpointerup={() => release(true)}
      onpointercancel={() => release(false)}
      onpointerleave={() => (pointer = null)}
      onclick={clicked}
      onkeydown={step}
      onblur={leave}
      data-testid="chart"
    ></div>
    {#if data && bar}
      <div bind:clientHeight={infoHeight} class="pointer-events-none absolute top-1.5 right-18 left-2 z-10 flex items-start gap-1 text-xs {tool || drag ? 'opacity-30' : listing && (store.lines.length || store.before) ? 'opacity-60' : '[&_button]:pointer-events-auto'}">
        <button class="btn min-h-6 bg-surface/85 px-1 text-muted-foreground {tool || drag ? '' : 'pointer-events-auto'}" aria-expanded={infoOpen} aria-label="차트 정보" title={infoOpen ? '차트 정보 접기' : '차트 정보 펼치기'} onclick={() => (infoOpen = !infoOpen)}>
          <Icon name="fold" size={14} class={infoOpen ? 'rotate-180' : ''} />
        </button>
        {#if infoOpen}
          <div class="min-w-0">
            <dl class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs [&>div]:rounded [&>div]:bg-surface/80 tabular-nums [&_dd]:text-foreground [&_dt]:text-muted-foreground [&>div]:flex [&>div]:items-center [&>div]:gap-1 [&>div]:whitespace-nowrap" data-testid="chart-values">
              <div>
                <dt class="sr-only">거래일</dt>
                <dd data-testid="chart-date">{bar.date}</dd>
                {#if !bar.finished}<dd class="badge text-warn!">미완성 봉</dd>{/if}
              </div>
              <div><dt>시가</dt><dd>{price(bar.open)}</dd></div>
              <div><dt>고가</dt><dd>{price(bar.high)}</dd></div>
              <div><dt>저가</dt><dd>{price(bar.low)}</dd></div>
              <div><dt>{style === 'heikin' ? '원시세 종가' : '종가'}</dt><dd class="font-medium" data-testid="chart-close">{price(bar.close)}</dd>
                {#if bar.changeRatePct != null}<dd title="앞 봉 종가와 견준 값" data-testid="chart-change"><span class="font-medium {signClass(bar.change)} {bar === latest ? 'sr-only' : ''}">{price(bar.change, true)} ({pct(bar.changeRatePct, true)})</span></dd>{/if}</div>
              <div><dt>거래량</dt><dd>{qty(bar.volume)}</dd></div>
              {#if held}<div><dt>평균단가</dt><dd data-testid="average-price">{price(held.avgPrice)}</dd></div>{/if}
            </dl>
            {#if style === 'heikin'}
              <div class="flex flex-wrap items-center gap-x-2.5 py-0.5 text-xs tabular-nums [&>span]:rounded [&>span]:bg-surface/80 text-muted-foreground" data-testid="heikin-values">
                <span class="font-medium text-foreground">하이킨아시</span>
                <span>시 {price(bar.heikinAshi.open)}</span><span>고 {price(bar.heikinAshi.high)}</span>
                <span>저 {price(bar.heikinAshi.low)}</span><span>종 {price(bar.heikinAshi.close)}</span>
                <span class="@max-2xl:sr-only">지표와 구간 재기는 원시세 기준입니다.</span>
              </div>
            {:else if missingHA && store.settings.style === 'heikin'}
              <p class="px-4 text-xs text-warn">서버가 하이킨아시를 지원하지 않아 일반 캔들로 표시합니다.</p>
            {/if}
            {#if rows.some((r) => r.def.pane !== 'own')}
              <ul class="flex flex-wrap items-center gap-x-2 text-xs [&>li]:rounded [&>li]:bg-surface/80" aria-label="가격과 거래량 위의 지표">
                <li>
                  <button class="btn min-h-6 px-1" aria-expanded={!brief} aria-label="지표 값" title={brief ? '지표 값 펴기' : '지표 값 접기'} onclick={() => narrow ? (narrowBrief = !brief) : store.set({ brief: !brief })}
                    ><Icon name="fold" size={12} class={brief ? '-rotate-90' : ''} /></button
                  >
                </li>
                {#each rows.filter((r) => r.def.pane !== 'own') as r (r.study.key)}<li>{@render legend(r)}</li>{/each}
              </ul>
            {/if}
          </div>
        {/if}
      </div>
    {/if}
    {#if data}
      {#if store.extending}
        <span role="status" class="pointer-events-none absolute bottom-9 left-12 z-10 rounded-md bg-popover px-2 py-1 text-xs shadow">이전 시세를 불러오는 중…</span>
      {/if}
      {#each own as { key, top, height }, i (key)}
        {const row = $derived(shown.find((r) => r.study.key === key))}
        <!-- Without a height the chart has not laid it out yet, and the values over the prices may reach down here. On a phone a low pane has room for one line, and in the last one that stands beside the mark of TradingView. -->
        {#if row && height && top > infoHeight}
          <div class="pointer-events-none absolute right-20 z-10 w-fit rounded bg-surface/80 px-1.5 text-xs [&_button]:pointer-events-auto {i === own.length - 1 && height < 56 ? 'left-12' : 'left-2'}" style:top="{top + Math.min(3, height - 24)}px">{@render legend(row, narrow && height < 72)}</div>
        {/if}
      {/each}
    {:else}
      <div class="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center text-sm text-muted-foreground">
        {#if store.busy}
          <p>일봉을 불러오는 중…</p>
        {:else if store.security}
          <button class="btn btn-outline" onclick={() => store.refresh()}>다시 시도</button>
        {:else}
          <p>보유 종목이나 관심종목의 이름을 누르면 차트가 열립니다.</p>
          <button class="btn btn-outline" onclick={onpick}>보유 종목 보기</button>
        {/if}
      </div>
    {/if}
  </div>
  {#if intraday && store.security}
    {#key store.security.market + store.security.code + unit}
      <Minutes api={store.api} security={store.security} {unit} {colors} {tint} {volumeOn} bind:live />
    {/key}
  {/if}
  </div>

  {#if store.security}
    <div class="flex flex-wrap items-center gap-x-2 border-t border-border px-2 py-1 text-xs @max-[22rem]:gap-x-1">
      {@render minutes('@xl:hidden')}
      <div class="flex" role="group" aria-label="보이는 기간">
        {#each SPANS[data?.interval ?? store.settings.interval] as choice (choice[0])}
          <button class="btn px-2 text-muted-foreground aria-pressed:bg-selected aria-pressed:font-semibold aria-pressed:text-accent @max-[22rem]:px-1.5" aria-pressed={!intraday && span === choice[0]} disabled={!data || intraday} onclick={() => chooseSpan(choice)}>{choice[0]}</button>
        {/each}
      </div>
      <span class="order-last w-full px-2 text-muted-foreground @2xl:order-none @2xl:w-auto @2xl:border-l @2xl:border-border @2xl:pl-3">
        {#if intraday}{live?.provider ? `${PROVIDER[live.provider]} · 원가격 · 한국 시간 · 15초마다 갱신` : '\u00a0'}
        {:else if data}{PROVIDER[data.provider] ?? data.provider} · {data.adjusted ? '수정주가' : '원가격'} · {when(data.asOf)} 받음{:else}&nbsp;{/if}
      </span>
      <button class="btn ml-auto px-2 text-muted-foreground aria-pressed:bg-selected aria-pressed:text-accent" aria-pressed={store.settings.log} disabled={intraday} title="같은 비율의 움직임을 같은 높이로 그립니다" onclick={() => store.set({ log: !store.settings.log })}>로그 눈금</button>
    </div>
    <footer class="flex flex-wrap justify-between gap-x-4 px-4 pb-2 text-[11px] text-muted-foreground">
      <span class="flex items-center gap-2">
        {#if intraday}{STYLES.solid.label}{:else if closeOnly}종가 기준{volumeOn ? ' · 거래량' : ''}{:else if style === 'bar'}왼쪽 시가 · 오른쪽 종가{:else}{STYLES[style].label}{/if}
        <span class="flex items-center gap-1"><span class="h-2.5 w-1.5 border border-up {style === 'candle' && !intraday ? '' : 'bg-up'}"></span>상승</span>
        <span class="flex items-center gap-1"><span class="h-2.5 w-1.5 bg-down"></span>하락</span>
      </span>
      {#if data?.bars.length && !intraday}
        <span data-testid="history-start" class="tabular-nums" title="저장된 시세는 {data.firstDate}부터입니다">{data.bars[0]!.date}부터 · {qty(String(data.bars.length))}봉</span>
      {/if}
      <!-- Licence notice; keep it visible (docs/research/stack-versions.md). -->
      <a class="hover:text-foreground/85" href="https://www.tradingview.com/" target="_blank" rel="noreferrer"
        >TradingView Lightweight Charts™, Copyright (с) 2025 TradingView, Inc.</a
      >
    </footer>
  {/if}
</div>
