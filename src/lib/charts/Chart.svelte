<script lang="ts">
  import { onMount } from 'svelte';
  import {
    AreaSeries,
    BarSeries,
    CandlestickSeries,
    createChart,
    HistogramSeries,
    LineSeries,
    LineStyle,
    PriceScaleMode,
    type IChartApi,
    type IPriceLine,
    type ISeriesApi,
    type LogicalRange,
    type SeriesType
  } from 'lightweight-charts';
  import type { Chart, ChartLine, Comparison } from '#lib/api/client.ts';
  import type { CompareStore } from '#lib/compare/store.svelte.ts';
  import { DASH, krw, native, num, pct, qty, signClass, UNIT } from '#lib/format.ts';
  import type { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import { theme } from '#lib/theme.svelte.ts';
  import { COLORS, DASHES, frame } from './colors.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import { Extremes } from './extremes.ts';
  import { Fill } from './fill.ts';
  import type { ChartStore } from './store.svelte.ts';
  import { defOf, label, lineLook, type Interval, type Study } from './studies.ts';
  import { LineMarks, placeOf, type Kind, type Part, type Placed, type Point } from './lines.ts';
  import Lines from './Lines.svelte';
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

  const INTERVALS = [
    { id: 'day', label: '일' },
    { id: 'week', label: '주' },
    { id: 'month', label: '월' }
  ] as const;
  const STYLES = [
    { id: 'candle', label: '캔들', icon: 'chart' },
    { id: 'bar', label: '시가·고가·저가·종가 바', icon: 'bars' },
    { id: 'line', label: '종가 선', icon: 'line' },
    { id: 'area', label: '종가 영역', icon: 'area' }
  ] as const;
  const style = $derived(store.settings.style);
  const closeOnly = $derived(style === 'line' || style === 'area');
  const BAR: Record<Interval, string> = { day: '일봉', week: '주봉', month: '월봉' };
  // Bars to show: about these spans, not exact dates. A chart opens with the second, or the only one.
  const SPANS: Record<Interval, [string, number][]> = {
    day: [['3개월', 65], ['6개월', 130], ['1년', 250], ['전체', Infinity]],
    week: [['1년', 52], ['2년', 104], ['전체', Infinity]],
    month: [['전체', Infinity]]
  };
  const colors = $derived(COLORS[theme.now]);
  const PROVIDER: Record<string, string> = { toss: '토스증권', kis: '한국투자증권', mock: '모의 자료' };

  let host: HTMLDivElement;
  let chart: IChartApi | undefined;
  let prices: ISeriesApi<'Candlestick' | 'Bar' | 'Area' | 'Line'>;
  let volume: ISeriesApi<'Histogram'>;
  let drawn: ISeriesApi<SeriesType>[] = []; // of the indicators
  let averageLine: IPriceLine | undefined;
  const extremes = new Extremes();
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
  let tool = $state<'measure' | Kind | null>(null);
  const measuring = $derived(tool === 'measure');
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
      grid: { vertLines: { style: LineStyle.Dotted } },
      crosshair: { mode: 0, vertLine: { style: LineStyle.Dashed }, horzLine: { style: LineStyle.Dashed } },
      rightPriceScale: { scaleMargins: { top: 0.14, bottom: 0.14 } },
      localization: { locale: 'ko-KR', dateFormat: 'yyyy-MM-dd' }
    });
    switchSeries();
    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      markExtremes(range);
      leaveSpan(range);
    });
    volume = chart.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, priceLineVisible: false, lastValueVisible: false }, 1);
    chart.panes().forEach((pane, i) => pane.setStretchFactor(i === 0 ? 4 : 0.8));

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

  function switchSeries() {
    const previous = prices;
    prices = style === 'candle' ? chart!.addSeries(CandlestickSeries, { upColor: 'transparent' })
      : style === 'bar' ? chart!.addSeries(BarSeries)
      : style === 'area' ? chart!.addSeries(AreaSeries, { lineWidth: 2, relativeGradient: true })
      : chart!.addSeries(LineSeries, { lineWidth: 2 });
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
      moved = false;
    }
    const bars = d?.bars ?? [];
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
    const { up, down } = colors;
    const accent = theme.now === 'dark' ? '#5cd9f4' : '#007895';
    chart!.applyOptions(frame(theme.now));
    // A hollow candle has no fill to lend the price line, so its colour is set here.
    const last = data?.bars.at(-1);
    const priceLineColor = last && +last.close < +last.open ? down : up;
    if (style === 'candle') prices.applyOptions({ borderUpColor: up, wickUpColor: up, downColor: down, borderDownColor: down, wickDownColor: down, priceLineColor });
    else if (style === 'bar') prices.applyOptions({ upColor: up, downColor: down, priceLineColor });
    else if (style === 'area') prices.applyOptions({ lineColor: accent, topColor: accent + '55', bottomColor: accent + '00' });
    else prices.applyOptions({ color: accent });
    volume.setData((data?.bars ?? []).map((b) => ({
      time: b.date, value: +b.volume, color: (+b.close === +b.open ? colors.volume : +b.close < +b.open ? down : up) + '88'
    })));
    if (averageLine) prices.removePriceLine(averageLine);
    averageLine = held ? prices.createPriceLine({ price: +held.avgPrice, color: colors.line, lineWidth: 1, lineStyle: LineStyle.LargeDashed, axisLabelVisible: true, title: '평균단가' }) : undefined;
    markExtremes(chart!.timeScale().getVisibleLogicalRange(), true);
  }

  // The highest and lowest price in view, named where they are.
  let marked = '';
  function markExtremes(range: LogicalRange | null, repaint = false) {
    const bars = data?.bars ?? [];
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

  // The span last asked for, until the user moves the chart away from it.
  let span = $state('');
  let settled: LogicalRange | null = null; // where that span put the chart
  let width = 0; // of the chart then
  function leaveSpan(range: LogicalRange | null) {
    if (!range || !settled || !data) return;
    // A new width, as in the full view, shows more or fewer bars by itself: show the span again.
    const again = host.clientWidth !== width && SPANS[data.interval].find(([name]) => name === span);
    if (again) return view(again);
    const slack = Math.max(1, (settled.to - settled.from) * 0.03); // a wider price scale moves it a little
    if (Math.abs(range.from - settled.from) > slack || Math.abs(range.to - settled.to) > slack) [span, settled] = ['', null];
  }

  function view([name, count]: [string, number]) {
    [span, settled, width] = [name, null, host.clientWidth];
    // The chart takes the range in its own next frame.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (span === name && host?.isConnected) settled = chart!.timeScale().getVisibleLogicalRange();
    }));
    const n = data?.bars.length ?? 0;
    const ahead = Math.min(26, data?.futureDates.length ?? 0);
    if (n) chart!.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - count), to: n + Math.max(3, ahead) });
  }

  function showRecent() {
    if (!rangeDue || !data || !host.clientWidth) return;
    // The chart sizes itself in its own observer; the next frame is after it.
    requestAnimationFrame(() => {
      if (!rangeDue || !data?.bars.length || !host?.clientWidth) return;
      rangeDue = false;
      view(SPANS[data.interval][1] ?? SPANS[data.interval][0]!);
    });
  }

  // New numbers for the same bars, as after adding an indicator, must not move the view.
  let on: string | null = null;
  let currentStyle: typeof style | undefined;
  $effect(() => {
    const next = data && `${data.barSetId} ${data.interval}`;
    if (!ready || (next === on && currentStyle === style)) return;
    if (currentStyle && currentStyle !== style) switchSeries();
    currentStyle = style;
    draw(data, next !== on);
    on = next;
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
    const bar = data.bars[Math.max(0, Math.min(data.bars.length - 1, i))]!;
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
    moved = true;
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
      else put({ date: bar.date, price: bar.close });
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
    const i = Math.max(0, Math.min(last, to));
    const range = chart!.timeScale().getVisibleLogicalRange();
    if (range && (i < range.from || i > range.to)) {
      const half = (range.to - range.from) / 2;
      chart!.timeScale().setVisibleLogicalRange({ from: i - half, to: i + half });
    }
    const target = data.bars[i]!;
    chart!.setCrosshairPosition(+target.close, target.date, prices);
    hovered = i;
  }

  // A line once chosen keeps the list open, so letting it go does not move the chart.
  $effect(() => {
    if (selected) listing = true;
  });
  /** Escape also ends the full view, when nothing nearer took it. */
  function escape(e: KeyboardEvent) {
    if (e.key !== 'Escape' || e.defaultPrevented || !store.maximized) return;
    if (!(e.target as HTMLElement).closest?.('input, select, textarea, dialog')) onmaximize();
  }

  function leave() {
    chart?.clearCrosshairPosition();
    hovered = null;
  }
</script>

<svelte:window onkeydown={escape} />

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

<div class="@container flex h-full flex-col overflow-y-auto text-[13px] text-foreground/85">
  {#if store.security}
    <header class="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2">
      <h3 class="text-base font-semibold tracking-tight text-foreground" data-testid="chart-title">
        {store.security.name} <span class="ml-1 text-xs font-normal text-muted-foreground">{store.security.code} · {BAR[data?.interval ?? store.settings.interval]}{data ? ` · ${UNIT[data.currency]}` : ''}</span>
      </h3>
      {#if data}
        <span class="ml-auto text-xs text-muted-foreground">
          {PROVIDER[data.provider] ?? data.provider} · {data.adjusted ? '수정주가' : '원가격'} · {new Date(data.asOf).toLocaleString('ko-KR')} 받음
        </span>
      {/if}
      <button
        class="btn btn-outline px-2 text-xs"
        title="시세 새로 받기"
        onclick={() => store.refresh()}
        disabled={store.busy}><Icon name="refresh" size={14} class={store.busy ? 'motion-safe:animate-spin' : ''} /><span class="@max-5xl:sr-only">{store.busy ? '받는 중…' : '시세 새로 받기'}</span></button
      >
    </header>
  {/if}
  {#if data}
    <div class="flex flex-wrap items-center gap-x-2 gap-y-1 border-y border-border bg-card px-4 py-1.5 text-xs" role="toolbar" aria-label="차트 도구">
      <Segmented options={STYLES} label="차트 유형" bind:value={() => style, (style) => store.set({ style })} />
      <Segmented options={INTERVALS} label="봉 주기" bind:value={() => store.settings.interval, (interval) => store.set({ interval })} />
      <span class="flex" role="group" aria-label="보이는 기간">
        {#each SPANS[data.interval] as choice (choice[0])}<button class="btn px-2 {span === choice[0] ? 'bg-muted!' : 'text-muted-foreground'}" aria-pressed={span === choice[0]} onclick={() => view(choice)}>{choice[0]}</button>{/each}
      </span>
      <button class="btn px-2 {store.settings.log ? 'bg-muted' : 'text-muted-foreground'}" aria-pressed={store.settings.log} title="같은 비율의 움직임을 같은 높이로 그립니다" onclick={() => store.set({ log: !store.settings.log })}>로그 눈금</button>
      <span class="ml-auto flex flex-wrap gap-1">
      <button class="btn btn-outline {measuring ? 'bg-muted!' : ''}" aria-pressed={measuring} aria-label="구간 재기" title="구간 재기: 두 봉 사이의 수익률, 최대 낙폭, 변동성" onclick={() => use('measure')}><Icon name="measure" size={14} /><span class="@max-5xl:hidden">구간 재기</span></button>
      <span class="flex rounded-lg border border-border" role="group" aria-label="선 긋기">
        <button class="btn px-2 {tool === 'horizontal' ? 'bg-muted!' : ''}" aria-pressed={tool === 'horizontal'} aria-label="수평선 긋기" title="수평선 긋기" onclick={() => use('horizontal')}><Icon name="horizontal" size={15} /></button>
        <button class="btn px-2 {tool === 'trend' ? 'bg-muted!' : ''}" aria-pressed={tool === 'trend'} aria-label="추세선 긋기" title="추세선 긋기" onclick={() => use('trend')}><Icon name="trend" size={15} /></button>
        {#if store.lines.length}<button class="btn px-2 tabular-nums {listing ? 'bg-muted!' : ''}" aria-expanded={listing} aria-label="선 목록 {store.lines.length}개" title="선 목록" onclick={() => (listing = !listing)}>{store.lines.length}</button>{/if}
      </span>
      <button
        class="btn btn-outline"
        aria-label="비교"
        title="이 종목을 비교에 넣고 비교 화면을 엽니다"
        onclick={() => {
          oncompare();
          if (store.security) compare.add(store.security);
        }}><Icon name="compare" size={14} /><span class="@max-5xl:hidden">비교</span></button
      >
      <button class="btn btn-outline" aria-label="지표" title="지표" onclick={() => studies.open()}><Icon name="study" size={14} /><span class="@max-4xl:hidden">지표</span></button>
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
    <dl class="flex flex-wrap items-center gap-x-3.5 gap-y-1 px-4 pt-2 pb-1 text-xs tabular-nums [&_dd]:text-foreground [&_dt]:text-muted-foreground [&>div]:flex [&>div]:items-center [&>div]:gap-1 [&>div]:whitespace-nowrap" data-testid="chart-values">
      <div>
        <dt class="sr-only">거래일</dt>
        <dd data-testid="chart-date">{bar.date}</dd>
        {#if !bar.finished}<dd class="badge text-warn!">미완성 봉</dd>{/if}
      </div>
      <div><dt>종가</dt><dd class="text-xl font-semibold tracking-tight" data-testid="chart-close">{price(bar.close)}</dd>
        {#if bar.changeRatePct != null}<dd title="앞 봉 종가와 견준 값" data-testid="chart-change"><span class="badge ml-1 text-xs! {signClass(bar.change)}">{price(bar.change, true)} ({pct(bar.changeRatePct, true)})</span></dd>{/if}</div>
      <div><dt>시가</dt><dd>{price(bar.open)}</dd></div>
      <div><dt>고가</dt><dd>{price(bar.high)}</dd></div>
      <div><dt>저가</dt><dd>{price(bar.low)}</dd></div>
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
      <button class="btn px-2" aria-label="구간 재기 끝내기" title="끝내기" onclick={() => use(null)}><Icon name="close" size={14} /></button>
    </div>
  {:else if data && tool}
    <p class="mx-4 mb-2 flex min-h-9 items-center rounded-[10px] bg-muted/60 px-3 text-xs text-muted-foreground" role="status" data-testid="drawing">
      {#if tool === 'horizontal'}차트에서 선을 그을 가격을 누르세요. {closeOnly ? '종가' : '고가 · 저가 · 시가 · 종가'} 가까이에서는 그 값에 맞춥니다.{:else if first}{first.date} · {price(first.price)}부터입니다. 끝 점을 누르세요.{:else}차트에서 시작 점을 누르세요. {closeOnly ? '종가' : '고가 · 저가 · 시가 · 종가'} 가까이에서는 그 값에 맞춥니다.{/if}
      <span class="ml-1 @max-4xl:hidden">키보드는 화살표로 옮기고 Enter를 누르면 종가에 놓입니다. Esc로 그만둡니다.</span>
    </p>
  {:else if data && (selected || (listing && (store.lines.length || store.erased)))}
    <Lines {store} bind:selected {price} onclose={() => ((listing = false), (selected = ''), (store.erased = null), host.focus())} />
  {/if}
  {#if data && store.lineError}<p role="alert" class="px-4 pb-1 text-xs text-danger">선을 처리하지 못했습니다: {store.lineError}</p>{/if}

  <div class="relative min-h-48 flex-1">
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      bind:this={host}
      class="h-full focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring {data ? '' : 'pointer-events-none opacity-0'}"
      role="group"
      aria-label="{store.security?.name ?? ''} {BAR[data?.interval ?? store.settings.interval]} {STYLES.find((s) => s.id === style)?.label} 차트. 왼쪽 · 오른쪽 화살표로 날짜를 옮깁니다."
      tabindex={data ? 0 : -1}
      onpointermovecapture={(e) => (moved ||= e.movementX !== 0 || e.movementY !== 0)}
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
          <button class="btn btn-outline" onclick={() => store.refresh()}>다시 시도</button>
          {#if store.maximized}<button class="btn" onclick={onmaximize}>원래 크기로</button>{/if}
        {:else}
          <p>보유 종목이나 관심종목의 이름을 누르면 차트가 열립니다.</p>
          <button class="btn btn-outline" onclick={onpick}>보유 종목 보기</button>
        {/if}
      </div>
    {/if}
  </div>

  {#if data}
    <footer class="flex flex-wrap justify-between gap-x-4 px-4 py-2 text-xs text-muted-foreground">
      <span class="flex items-center gap-2">
        {#if closeOnly}종가 기준 · 거래량{:else if style === 'bar'}왼쪽 시가 · 오른쪽 종가{:else}캔들{/if}
        <span class="flex items-center gap-1"><span class="h-2.5 w-1.5 border border-up {style === 'candle' ? '' : 'bg-up'}"></span>상승</span>
        <span class="flex items-center gap-1"><span class="h-2.5 w-1.5 bg-down"></span>하락</span>
      </span>
      <!-- Licence notice; keep it visible (docs/research/stack-versions.md). -->
      <a class="hover:text-foreground/85" href="https://www.tradingview.com/" target="_blank" rel="noreferrer"
        >TradingView Lightweight Charts™, Copyright (с) 2025 TradingView, Inc.</a
      >
    </footer>
  {/if}
</div>
