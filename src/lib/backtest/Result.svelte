<script lang="ts">
  import { onMount } from 'svelte';
  import { createChart, LineSeries, PriceScaleMode, type IChartApi, type ISeriesApi } from 'lightweight-charts';
  import type { Backtest } from '#lib/api/client.ts';
  import { COLORS, DASHES, frame } from '#lib/charts/colors.ts';
  import { fitAll } from '#lib/charts/fit.ts';
  import { krw, num, pct } from '#lib/format.ts';
  import { theme } from '#lib/theme.svelte.ts';
  import Segmented from '#lib/ui/Segmented.svelte';
  import { describe } from './draft.ts';

  let { view }: { view: Backtest } = $props();
  const TAX = [{ id: 'afterTax', label: '세금 뒤' }, { id: 'beforeTax', label: '세금 전' }] as const;
  let tax = $state<(typeof TAX)[number]['id']>('afterTax');
  type Figures = Backtest['runs'][number]['afterTax'];

  const ROWS: { label: string; of: (f: Figures) => string; sub?: (f: Figures) => string }[] = [
    { label: '한 해 수익률', of: (f) => pct(f.cagrPct, true), sub: (f) => `${num(f.multiple)}배` },
    { label: '가장 컸던 낙폭', of: (f) => pct(f.maxDrawdownPct), sub: (f) => (f.troughDate ? `${f.peakDate.slice(0, 7)} → ${f.troughDate.slice(0, 7)}` : '') },
    { label: '본전 회복까지 가장 오래', of: (f) => `${f.underwaterMonths}개월` },
    { label: '가장 나빴던 해', of: (f) => (f.worstYear ? pct(f.worstYearPct, true) : '—'), sub: (f) => f.worstYear && `${f.worstYear}년` },
    { label: '변동성', of: (f) => pct(f.volatilityPct) },
    { label: '샤프 비율', of: (f) => num(f.sharpe) },
    { label: '앞 절반 한 해', of: (f) => pct(f.firstHalfPct, true) },
    { label: '뒤 절반 한 해', of: (f) => pct(f.secondHalfPct, true) },
    { label: '한 해에 바꾼 비율', of: (f) => pct(f.turnoverPct) }
  ];

  const color = (i: number) => (i ? COLORS[theme.now].lines[i - 1]! : COLORS[theme.now].line);
  let host: HTMLDivElement;
  let chart: IChartApi | undefined;
  let series: ISeriesApi<'Line'>[] = [];
  let ready = $state(false);
  onMount(() => {
    chart = createChart(host, { autoSize: true, layout: { background: { color: 'transparent' }, attributionLogo: true }, crosshair: { mode: 0 }, localization: { locale: 'ko-KR', dateFormat: 'yyyy-MM-dd' } });
    ready = true;
    return () => chart?.remove();
  });
  // Numbers here only place pixels.
  $effect(() => {
    if (!ready) return;
    chart!.applyOptions(frame(theme.now));
    chart!.priceScale('right').applyOptions({ mode: PriceScaleMode.Logarithmic });
    for (const s of series) chart!.removeSeries(s);
    series = view.runs.map((r, i) => {
      const s = chart!.addSeries(LineSeries, { color: color(i), lineWidth: 2, lineStyle: DASHES[i % DASHES.length]!.style, priceLineVisible: false, lastValueVisible: false, title: '' });
      s.setData(view.dates.map((time, k) => ({ time, value: +r.values[k]! })));
      return s;
    });
    fitAll(chart!);
  });
</script>

<section class="card mb-3 px-4 py-3" aria-labelledby="result-title" data-testid="backtest-result">
  <div class="mb-3 flex flex-wrap items-start justify-between gap-2">
    <div class="min-w-0">
      <h2 id="result-title" class="font-medium text-foreground">{describe(view.spec)}</h2>
      <p class="text-xs text-muted-foreground tabular-nums">{view.from} ~ {view.to} · {view.months}개월 · {view.spec.currency === 'KRW' ? '원화' : '달러'} 기준{#if view.mock}<span class="badge ml-2 text-warn">모의 자료</span>{/if}</p>
    </div>
    <Segmented label="세금" options={TAX} bind:value={tax} />
  </div>
  {#if view.mock}<p class="notice mb-3">지어낸 자료로 돌린 결과입니다. 실제 시장과 아무 관계가 없습니다.</p>{/if}

  <div class="scroll-x">
    <table class="grid-table" aria-label="전략과 단순한 대안 비교" data-testid="backtest-table">
      <thead class="text-muted-foreground">
        <tr class="text-right align-bottom"><th class="text-left"></th>
          {#each view.runs as r, i (r.id)}
            <th class="min-w-24 {i ? '' : 'text-foreground'}">
              <svg class="ml-auto" width="24" height="6" aria-hidden="true"><line x1="0" y1="3" x2="24" y2="3" stroke={color(i)} stroke-width="2" stroke-dasharray={DASHES[i % DASHES.length]!.dash} /></svg>{r.label}
            </th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each ROWS as row (row.label)}
          <tr class="text-right"><td class="text-left">{row.label}</td>
            {#each view.runs as r, i (r.id)}
              <td class="tabular-nums {i ? '' : 'font-medium text-foreground'}">{row.of(r[tax])}{#if row.sub?.(r[tax])}<span class="block text-xs font-normal text-muted-foreground">{row.sub(r[tax])}</span>{/if}</td>
            {/each}
          </tr>
        {/each}
        {#if tax === 'afterTax' && view.runs[0]?.stressPct != null}
          <tr class="text-right"><td class="text-left">거래·환전 비용 2배 시 연 수익률</td>
            {#each view.runs as r (r.id)}<td>{pct(r.stressPct!, true)}</td>{/each}
          </tr>
          {#if view.runs[0]?.cash}
            {#each ['paid', 'end', 'profit'] as key (key)}
              <tr class="text-right"><td class="text-left">{key === 'paid' ? '납입 원금' : key === 'end' ? '세후 잔액' : '세후 손익'}</td>
                {#each view.runs as r (r.id)}<td class="tabular-nums">{krw(r.cash![key as 'paid' | 'end' | 'profit'], key === 'profit')}원</td>{/each}
              </tr>
            {/each}
          {/if}
        {/if}
      </tbody>
    </table>
  </div>

  {#if view.confidencePct != null}
    <p class="mt-3" data-testid="confidence">
      <strong class="font-medium text-foreground">그대로 둔 것보다 수익이 높다고 볼 확신도 {view.confidencePct}%.</strong>
      세금 뒤 기준이고, 지금까지 해 본 설정 {view.tries}가지를 반영했습니다. 50%는 동전 던지기와 같고, 흔히 95%는 넘어야 우연이 아니라고 봅니다. 낙폭을 줄인 효과는 여기에 들어가지 않습니다.
    </p>
  {/if}

  <div bind:this={host} class="mt-3 h-64" role="img" aria-label="{view.from}에 100이던 돈의 변화. 숫자는 위 표에 있습니다."></div>
  <p class="mt-1 text-xs text-muted-foreground">시작을 100으로 둔 월말 값입니다(세금 전). 세로는 같은 비율을 같은 높이로 그립니다.</p>
  <ul class="mt-3 list-disc pl-4 text-xs text-muted-foreground">
    {#each view.notes as n (n)}<li>{n}</li>{/each}
  </ul>
  <!-- Licence notice; keep it visible (docs/research/stack-versions.md). -->
  <p class="mt-2 text-right text-xs text-muted-foreground">
    <a class="hover:text-foreground/85" href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView Lightweight Charts™, Copyright (с) 2025 TradingView, Inc.</a>
  </p>
</section>
