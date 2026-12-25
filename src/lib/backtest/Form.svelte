<script lang="ts">
  import type { BacktestData, BacktestSpec } from '#lib/api/client.ts';
  import MoneyField from '#lib/principles/MoneyField.svelte';
  import NumberField from '#lib/principles/NumberField.svelte';
  import { percentError } from '#lib/principles/draft.ts';
  import Segmented from '#lib/ui/Segmented.svelte';
  import { MOST, monthError, toSpec, trendError, type Draft } from './draft.ts';

  let { data, draft = $bindable(), busy, running, onrun }: { data: BacktestData; draft: Draft; busy: boolean; running: boolean; onrun: (s: BacktestSpec) => void } = $props();
  const id = $props.id();
  const REBALANCE = [{ id: 'yearly', label: '해마다' }, { id: 'monthly', label: '달마다' }, { id: 'none', label: '안 함' }] as const;
  const CURRENCY = [{ id: 'KRW', label: '원화' }, { id: 'USD', label: '달러' }] as const;
  const spec = $derived(toSpec(draft));
</script>

{#snippet month(label: string, key: 'from' | 'to', hint: string)}
  {const error = $derived(monthError(draft[key]))}
  <div class="flex min-w-0 flex-col gap-1">
    <label for="{id}-{key}">{label}</label>
    <input id="{id}-{key}" bind:value={draft[key]} placeholder="2007-01" inputmode="numeric" autocomplete="off" maxlength="7" aria-invalid={!!error} aria-describedby="{id}-{key}-note" class="field min-h-9 w-28 tabular-nums" />
    <p id="{id}-{key}-note" class="text-xs {error ? 'text-danger' : 'text-muted-foreground'}">{error || hint}</p>
  </div>
{/snippet}

<form
  class="card mb-3 flex flex-col gap-4 px-4 py-3"
  aria-label="백테스트 설정"
  onsubmit={(e) => {
    e.preventDefault();
    if (spec && !busy) onrun(spec);
  }}
>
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

  <div class="flex flex-wrap items-center gap-3">
    <button type="submit" class="btn btn-primary" disabled={busy || !spec}>{running ? '계산 중…' : '돌려 보기'}</button>
    {#if !spec}<span class="text-danger">잘못 적은 칸이 있습니다.</span>{/if}
  </div>
</form>
