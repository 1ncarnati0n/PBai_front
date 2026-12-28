<script lang="ts">
  import type { BacktestData, BacktestSpec } from '#lib/api/client.ts';
  import { toSpec, type Draft } from './draft.ts';
  import MoneyField from '#lib/principles/MoneyField.svelte';
  import NumberField from '#lib/principles/NumberField.svelte';
  import { percentError, digits } from '#lib/principles/draft.ts';
  import SpecFields from './SpecFields.svelte';

  let { data, draft = $bindable(), busy, running, onrun }: { data: BacktestData; draft: Draft; busy: boolean; running: boolean; onrun: (s: BacktestSpec) => void } = $props();
  const spec = $derived(toSpec(draft));
</script>

<form
  class="card mb-3 flex flex-col gap-4 px-4 py-3"
  aria-label="백테스트 설정"
  onsubmit={(e) => {
    e.preventDefault();
    if (spec && !busy) onrun(spec);
  }}
>
  <SpecFields {data} bind:draft />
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
      {#if draft.currency !== 'KRW'}<p class="text-danger">기준 통화를 원화로 바꿔 주세요.</p>{/if}
      {#if +digits(draft.plan.monthlyKrw) > 1e9}<p class="text-danger">월 적립금은 10억 원까지입니다.</p>{/if}
    {/if}
  </div>

  <div class="flex flex-wrap items-center gap-3">
    <button type="submit" class="btn btn-primary" disabled={busy || !spec}>{running ? '계산 중…' : '돌려 보기'}</button>
    {#if !spec}<span class="text-danger">잘못 적은 칸이 있습니다.</span>{/if}
  </div>
</form>
