<script lang="ts">
  import type { BacktestData } from '#lib/api/client.ts';
  import MoneyField from '#lib/principles/MoneyField.svelte';
  import NumberField from '#lib/principles/NumberField.svelte';
  import { percentError, digits } from '#lib/principles/draft.ts';
  import Segmented from '#lib/ui/Segmented.svelte';
  import { SHORT, blankAssumptions, MOST, monthError, trendError, type Draft } from './draft.ts';

  // What decides a backtest's result; also part of a strategy's card.
  let { data, draft = $bindable() }: { data: BacktestData; draft: Draft } = $props();
  const id = $props.id();
  const REBALANCE = [{ id: 'yearly', label: '해마다' }, { id: 'monthly', label: '달마다' }, { id: 'none', label: '안 함' }] as const;
  const CURRENCY = [{ id: 'KRW', label: '원화' }, { id: 'USD', label: '달러' }] as const;
</script>

{#snippet month(label: string, key: 'from' | 'to', hint: string)}
  {const error = $derived(monthError(draft[key]))}
  <div class="flex min-w-0 flex-col gap-1">
    <label for="{id}-{key}">{label}</label>
    <input id="{id}-{key}" bind:value={draft[key]} placeholder="2007-01" inputmode="numeric" autocomplete="off" maxlength="7" aria-invalid={!!error} aria-describedby="{id}-{key}-note" class="field min-h-9 w-28 tabular-nums" />
    <p id="{id}-{key}-note" class="text-xs {error ? 'text-danger' : 'text-muted-foreground'}">{error || hint}</p>
  </div>
{/snippet}

<fieldset>
  <legend class="mb-2 font-medium text-foreground">무엇을 얼마나 (합이 100%)</legend>
  <div class="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
    {#each data.assets as a (a.id)}
      <NumberField label={a.label} bind:value={draft.weights[a.id]} unit="%" failed={percentError(draft.weights[a.id] || '0', 0)} hint="{a.from.slice(0, 4)}년부터" />
    {/each}
  </div>
</fieldset>

<div class="flex flex-wrap gap-x-6 gap-y-3">
  <div class="flex flex-col items-start gap-1"><span>비중 되돌리기</span><Segmented label="비중 되돌리기" options={REBALANCE} bind:value={draft.rebalance} /></div>
  <div class="flex flex-col items-start gap-1"><span>기준 통화</span><Segmented label="기준 통화" options={CURRENCY} bind:value={draft.currency} /></div>
  {@render month('시작 달', 'from', '비우면 가능한 때부터')}
  {@render month('마지막 달', 'to', '비우면 최근까지')}
</div>

<div class="flex flex-wrap items-start gap-x-6 gap-y-3">
  <label class="flex min-h-9 max-w-md items-center gap-2"><input type="checkbox" bind:checked={draft.trend} /> 추세 규칙: 월말 가격이 평균보다 높지 않으면 단기국채로 바꾸기</label>
  {#if draft.trend}<NumberField label="평균을 내는 기간" bind:value={draft.trendMonths} unit="개월" failed={trendError(draft)} hint="흔히 10개월" />{/if}
</div>

<details>
  <summary class="min-h-6 cursor-pointer text-foreground/85 hover:text-foreground">비용과 세금</summary>
  <div class="mt-2 grid gap-3 @md:grid-cols-2 @2xl:grid-cols-3">
    <NumberField label="거래 비용" bind:value={draft.costPct} unit="%" failed={percentError(draft.costPct, 0, MOST.costPct)} hint="살 때와 팔 때 각각" />
    <NumberField label="양도세율" bind:value={draft.gainsTaxPct} unit="%" failed={percentError(draft.gainsTaxPct, 0, MOST.gainsTaxPct)} hint="해외 주식 22%" />
    <MoneyField label="한 해 공제액" bind:value={draft.deductionKrw} hint="해외 주식 250만 원" />
    <NumberField label="배당 · 이자 세율" bind:value={draft.incomeTaxPct} unit="%" failed={percentError(draft.incomeTaxPct, 0, MOST.incomeTaxPct)} hint="15.4%" />
    <NumberField label="주식 배당률 가정" bind:value={draft.dividendYieldPct} unit="%" failed={percentError(draft.dividendYieldPct, 0, MOST.dividendYieldPct)} hint="자료에 배당이 따로 없어 가정합니다" />
    <MoneyField label="시작 금액" bind:value={draft.startKrw} hint="공제액의 효과를 정합니다" />
  </div>
</details>

<div class="border-t border-border pt-3">
  <label class="inline-flex cursor-pointer items-center gap-2">
    <input type="checkbox" checked={!!draft.plan} onchange={(e) => {
      if (e.currentTarget.checked) {
        draft.currency = 'KRW';
        draft.plan = { koreaCode: '', koreaPct: '0', monthlyKrw: '0', exchangePct: '0', expensePct: '0' };
      } else delete draft.plan;
    }} />
    국내 종목 · 월 적립 · 환전 비용과 보수
  </label>
  {#if draft.plan}
    <div class="mt-3 grid grid-cols-2 gap-3 @2xl:grid-cols-3 @5xl:grid-cols-5">
      <label class="flex flex-col gap-1">국내 종목 코드<input class="field min-h-9 min-w-0" placeholder="예) 005930" bind:value={draft.plan.koreaCode} maxlength="6" /></label>
      <NumberField label="국내 비중" bind:value={draft.plan.koreaPct} unit="%" failed={percentError(draft.plan.koreaPct, 0)} hint="해외 자산과 합쳐 100%" />
      <MoneyField label="월 적립금" bind:value={draft.plan.monthlyKrw} hint="다음 달부터" />
      <NumberField label="환전 비용" bind:value={draft.plan.exchangePct} unit="%" failed={percentError(draft.plan.exchangePct, 0, 5)} hint="편도, 최대 5%" />
      <NumberField label="연 운용 보수" bind:value={draft.plan.expensePct} unit="%" failed={percentError(draft.plan.expensePct, 0, 5)} hint="전체 자산, 최대 5%" />
    </div>
    <p class="mt-2 text-xs text-muted-foreground">원화 기준입니다. 국내 종목은 일봉 차트를 먼저 열어 주세요. 공통 거래일이 24개월 이상 필요합니다. 가격에 포함된 보수는 제외하세요.</p>
    <label class="mt-3 inline-flex cursor-pointer items-center gap-2">
      <input type="checkbox" checked={!!draft.plan.assumptions} onchange={(e) => {
        if (!draft.plan) return;
        if (e.currentTarget.checked) draft.plan.assumptions = blankAssumptions();
        else delete draft.plan.assumptions;
      }} />
      국내 배당·세금과 자산별 추가 보수
    </label>
    {#if draft.plan.assumptions}
      {const a = $derived(draft.plan.assumptions)}
      <p class="mt-1 text-xs text-muted-foreground">직접 정한 가정입니다. 국내 배당은 보유 일수에 따라 세후 재투자합니다. 가격에 이미 반영된 배당과 보수는 0으로 두세요.</p>
      <div class="mt-3 grid grid-cols-2 gap-3 @2xl:grid-cols-3 @5xl:grid-cols-4">
        <NumberField label="국내 연 배당률" unit="%" bind:value={a.koreaYieldPct} failed={percentError(a.koreaYieldPct, 0, 30)} />
        <NumberField label="국내 배당세율" unit="%" bind:value={a.koreaIncomeTaxPct} failed={percentError(a.koreaIncomeTaxPct, 0)} />
        <NumberField label="국내 매도세율" unit="%" bind:value={a.koreaSellTaxPct} failed={percentError(a.koreaSellTaxPct, 0, 5)} />
        {#each Object.keys(SHORT) as asset (asset)}
          <NumberField label="{SHORT[asset as keyof typeof SHORT]} 추가 연 보수" unit="%" bind:value={() => a.fees[asset] ?? '0', (v) => a.fees[asset] = v} failed={percentError(a.fees[asset] ?? '0', 0, 5)} />
        {/each}
      </div>
      {#if !+draft.plan.koreaPct && [+a.koreaYieldPct, +a.koreaIncomeTaxPct, +a.koreaSellTaxPct, Number(a.fees.kr_asset)].some(Boolean)}
        <p class="text-danger">국내 종목 비중을 먼저 지정하세요.</p>
      {/if}
    {/if}
    {#if draft.currency !== 'KRW'}<p class="text-danger">기준 통화를 원화로 바꿔 주세요.</p>{/if}
    {#if +digits(draft.plan.monthlyKrw) > 1e9}<p class="text-danger">월 적립금은 10억 원까지입니다.</p>{/if}
  {/if}
</div>
