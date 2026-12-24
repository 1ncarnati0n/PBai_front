<script lang="ts">
  import { onMount } from 'svelte';
  import { createChart, LineSeries, type IChartApi, type ISeriesApi } from 'lightweight-charts';
  import type { History, Portfolio } from '#lib/api/client.ts';
  import { krw, pct, usd } from '#lib/format.ts';
  import type { PortfolioStore } from './store.svelte.ts';

  type Point = History['points'][number];
  // One measure at a time: won, percent and a rate do not share an axis.
  type Measure = { id: string; label: string; unit: 'krw' | 'pct' | 'fx'; of: (p: Point) => string | null };

  let { store, data }: { store: PortfolioStore; data: Portfolio } = $props();

  const LINE = '#e4e4e7'; // neutral: red, blue and amber already mean up, down and warning here
  const FIXED: Measure[] = [
    { id: 'total', label: '총자산', unit: 'krw', of: (p) => p.totalKrw },
    { id: 'gross', label: '시장 노출 (배수 반영)', unit: 'pct', of: (p) => p.grossPct },
    { id: 'usd', label: '달러 실효 노출', unit: 'pct', of: (p) => p.usdEffectivePct },
    { id: 'fx', label: 'USD/KRW', unit: 'fx', of: (p) => p.fxUsdKrw }
  ];
  const text = (unit: Measure['unit'], v: string | null | undefined) =>
    v == null ? '배수 모름' : unit === 'krw' ? `${krw(v)}원` : unit === 'pct' ? pct(v) : usd(v);

  let history = $state.raw<History | null>(null);
  let failed = $state('');
  let retries = $state(0);
  let chosen = $state('total');
  let hovered = $state<number | null>(null);

  let host = $state<HTMLDivElement>();
  let chart: IChartApi | undefined;
  // `days` holds every date without a value, so a position on the chart is an index
  // into points. The values are drawn by one series per unbroken run.
  let days: ISeriesApi<'Line'> | undefined;
  let runs: ISeriesApi<'Line'>[] = [];
  let owner: (ISeriesApi<'Line'> | undefined)[] = [];
  let ready = $state(false);

  const measures = $derived<Measure[]>([
    ...FIXED,
    ...(history?.underlyings ?? []).map((u) => ({
      id: `u:${u.id}`,
      label: `${u.label} 노출`,
      unit: 'pct' as const,
      // Not listed that day: not held, which is a real 0.
      of: (p: Point) => {
        const e = p.exposures.find((x) => x.id === u.id);
        return e ? e.grossPct : '0';
      }
    }))
  ]);
  const measure = $derived(measures.find((m) => m.id === chosen) ?? FIXED[0]!);
  const points = $derived(history?.points ?? []);
  const index = $derived(Math.min(hovered ?? Infinity, points.length - 1));
  const point = $derived(points[index]);

  // Again after 새로고침 or a correction: `data` is replaced each time.
  $effect(() => {
    void retries;
    void data.snapshotId;
    let stale = false;
    store.history(data.accountId).then((r) => {
      if (stale) return;
      failed = r.error;
      history = r.view;
    });
    return () => (stale = true);
  });

  onMount(() => {
    chart = createChart(host!, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, textColor: '#a1a1a1', attributionLogo: true },
      grid: { vertLines: { color: 'rgba(255,255,255,0.06)' }, horzLines: { color: 'rgba(255,255,255,0.06)' } },
      rightPriceScale: { borderColor: 'rgba(255,255,255,0.1)' },
      timeScale: { borderColor: 'rgba(255,255,255,0.1)' },
      crosshair: { mode: 0 },
      localization: { locale: 'ko-KR', dateFormat: 'yyyy-MM-dd' }
    });
    days = chart.addSeries(LineSeries, { priceLineVisible: false, lastValueVisible: false });
    chart.subscribeCrosshairMove((e) => {
      const i = e.logical;
      hovered = i != null && i >= 0 && i < points.length ? i : null;
    });
    ready = true;
    return () => chart?.remove();
  });

  // Numbers here only place pixels; every figure shown as text is the backend's decimal string.
  $effect(() => {
    if (!ready || !days) return;
    const m = measure;
    hovered = null;
    for (const old of runs) chart!.removeSeries(old);
    runs = [];
    owner = [];
    // The axis takes its labels from the first series.
    const priceFormat = { type: 'custom' as const, minMove: m.unit === 'krw' ? 1 : 0.01, formatter: (v: number) => text(m.unit, String(v)) };
    days.applyOptions({ priceFormat });
    days.setData(points.map((p) => ({ time: p.date })));
    // An unknown day ends the run: a line across it would read as an estimate.
    let run: { time: string; value: number }[] = [];
    const close = () => {
      if (!run.length) return;
      const series = chart!.addSeries(LineSeries, {
        color: LINE,
        lineWidth: 2,
        pointMarkersVisible: true,
        priceLineVisible: false,
        lastValueVisible: false,
        lineVisible: run.length > 1, // a lone day is a dot, not a level that lasted
        priceFormat
      });
      series.setData(run);
      runs.push(series);
      for (let k = 0; k < run.length; k++) owner.push(series);
      run = [];
    };
    for (const p of points) {
      const v = m.of(p);
      if (v == null) {
        close();
        owner.push(undefined);
      } else run.push({ time: p.date, value: +v });
    }
    close();
    chart!.timeScale().fitContent();
  });

  function step(e: KeyboardEvent) {
    const last = points.length - 1;
    const to = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: last }[e.key];
    if (to === undefined || last < 0) return;
    e.preventDefault();
    const i = Math.max(0, Math.min(last, to));
    const v = measure.of(points[i]!);
    if (v != null && owner[i]) chart!.setCrosshairPosition(+v, points[i]!.date, owner[i]!);
    else chart!.clearCrosshairPosition();
    hovered = i;
  }
  function leave() {
    chart?.clearCrosshairPosition();
    hovered = null;
  }
</script>

<div class="card p-4">
{#if failed}
  <p role="alert" class="mb-2 text-red-300">추이를 읽지 못했습니다: {failed}</p>
  <button class="btn" onclick={() => retries++}>다시 시도</button>
{:else if !history}
  <p class="text-muted-foreground">불러오는 중…</p>
{:else}
  <div class="mb-3 flex flex-wrap-reverse items-end gap-x-3 gap-y-2">
    <span class="order-2 ml-auto flex items-center gap-2"><label for="trend-measure" class="text-xs text-muted-foreground">보는 값</label>
    <select id="trend-measure" class="field" bind:value={chosen}>
      {#each measures as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
    </select></span>
    {#if point}
      <p class="tabular-nums" data-testid="trend-value">
        <span class="block text-xs text-muted-foreground">{point.date}</span>
        <span class="text-2xl font-semibold tracking-tight text-foreground">{text(measure.unit, measure.of(point))}</span>
      </p>
    {/if}
  </div>
  {#if points.length < 2}
    <p class="mb-2 text-muted-foreground">
      {points.length ? '기록이 하루치뿐입니다.' : '아직 온전한 기록이 없습니다.'} 날짜가 다른 기록이 둘 이상 쌓이면 선이 그려집니다. 서버를 켜 두면 하루에 한 번 자동으로
      기록합니다.
    </p>
  {/if}
{/if}

<!-- Always mounted: the chart is created once. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  bind:this={host}
  class="h-64 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring {points.length > 1 ? '' : 'hidden'}"
  role="group"
  aria-label="{measure.label} 추이 차트. 왼쪽 · 오른쪽 화살표로 날짜를 옮깁니다."
  tabindex={points.length > 1 ? 0 : -1}
  onkeydown={step}
  onblur={leave}
  data-testid="trend-chart"
></div>

{#if history && points.length}
  <ul class="mt-3 list-disc pl-4 text-xs text-muted-foreground">
    <li>하루에 한 점입니다. 그날의 마지막 온전한 기록을 씁니다.</li>
    {#if measure.unit === 'krw'}<li>총자산에는 입출금이 섞여 있어, 오르내림이 수익률은 아닙니다.</li>{/if}
    {#if measure.unit === 'pct'}<li>지난 날에도 지금의 분류와 묶음을 적용했습니다. 배수를 모르는 날은 선이 끊깁니다.</li>{/if}
    {#if history.incompleteDays.length}
      <li>현금이나 환율이 빠져 뺀 날 {history.incompleteDays.length}일: {history.incompleteDays.join(', ')}</li>
    {/if}
    {#if history.truncated}<li>최근 {points.length}일만 보여 줍니다.</li>{/if}
  </ul>
  <details class="mt-2">
    <summary class="min-h-6 cursor-pointer text-foreground/85 hover:text-foreground">표로 보기</summary>
    <table class="mt-1 tabular-nums" aria-label="{measure.label} 날짜별 값">
      <thead class="text-muted-foreground">
        <tr class="[&>th]:px-2 [&>th]:py-0.5 [&>th]:font-normal"><th class="text-left">날짜</th><th class="text-right">{measure.label}</th></tr>
      </thead>
      <tbody>
        {#each points.toReversed() as p (p.date)}
          <tr class="[&>td]:px-2 [&>td]:py-0.5"><td>{p.date}</td><td class="text-right text-foreground">{text(measure.unit, measure.of(p))}</td></tr>
        {/each}
      </tbody>
    </table>
  </details>
  <!-- Licence notice; keep it visible (docs/research/stack-versions.md). -->
  <p class="mt-2 text-right text-xs text-muted-foreground">
    <a class="hover:text-foreground/85" href="https://www.tradingview.com/" target="_blank" rel="noreferrer"
      >TradingView Lightweight Charts™, Copyright (с) 2025 TradingView, Inc.</a
    >
  </p>
{/if}
</div>
