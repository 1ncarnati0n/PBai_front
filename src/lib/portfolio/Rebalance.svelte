<script lang="ts">
  import Dropdown from '#lib/ui/Dropdown.svelte';
  import type { Portfolio, RebalanceView, TargetsView } from '#lib/api/client.ts';
  import { beyond, krw, pct, qty } from '#lib/format.ts';
  import { digits, moneyError } from '#lib/principles/draft.ts';
  import MoneyField from '#lib/principles/MoneyField.svelte';
  import OverLimit from './OverLimit.svelte';
  import type { PortfolioStore } from './store.svelte.ts';

  // `basis` changes when the snapshot, the targets or the groups do: the answer goes, what was entered stays.
  let { store, data, targets, basis }: { store: PortfolioStore; data: Portfolio; targets: TargetsView; basis: string } = $props();
  let typed = $state('');
  const depositKrw = $derived(digits(typed) || '0');
  let onlyDeposit = $state(false);
  let picked = $state('');
  const options = $derived([
    { id: '', label: '보유 종목만' },
    ...(targets.candidates ?? []).filter((c) => targets.lines.some((l) => l.id === c.target && +l.targetPct > 0))
      .map((c) => ({ id: c.market + ':' + c.code, label: c.name + ' · ' + c.code }))
  ]);
  const candidate = $derived(options.some((o) => o.id === picked) ? picked : ''); // it may be held by now
  let feePct = $state('0');
  let sellTaxPct = $state('0');
  let view = $state.raw<RebalanceView | null>(null);
  let failed = $state('');
  let busy = $state(false);
  const plan = $derived(view?.plan);
  $effect(() => {
    void basis;
    view = null;
    failed = '';
  });

  async function preview(event: SubmitEvent) {
    event.preventDefault();
    if (busy || moneyError(typed)) return;
    busy = true;
    view = null;
    failed = '';
    const asked = basis;
    const r = await store.previewRebalance(targets.accountId, data.snapshotId, targets.version, { feePct, sellTaxPct }, { depositKrw, onlyDeposit, candidate });
    busy = false;
    if (asked !== basis) return void (failed = '그사이 계좌나 목표가 바뀌었습니다. 다시 계산하세요.');
    view = r.view;
    failed = r.status === 409 ? '계좌나 목표가 바뀌었습니다. 계좌를 새로 받은 뒤 다시 계산하세요.' : r.error;
  }
</script>

<details class="card px-4 py-3" data-testid="rebalance">
  <summary class="cursor-pointer text-[15px] font-semibold tracking-tight">리밸런싱 미리보기</summary>
  <p class="mt-2 text-muted-foreground">저장한 목표에 맞춰 보유 종목을 몇 주씩 사고팔면 어떻게 달라지는지 계산합니다. 목표가 없는 자산은 0%로 계산하며 주문은 전송하지 않습니다.</p>
  <form onsubmit={preview} oninput={() => { view = null; failed = ''; }}>
  <fieldset disabled={busy} class="my-3 flex min-w-0 flex-wrap items-start gap-x-3 gap-y-2">
    <label class="flex flex-col gap-1">매매 수수료율 (%)
      <input class="field w-32 tabular-nums" inputmode="decimal" required pattern={"[0-9]{1,2}([.][0-9]{1,4})?"} bind:value={feePct} />
    </label>
    <label class="flex flex-col gap-1">매도세율 (%)
      <input class="field w-32 tabular-nums" inputmode="decimal" required pattern={"[0-9]{1,2}([.][0-9]{1,4})?"} bind:value={sellTaxPct} />
    </label>
    <div class="w-44"><MoneyField label="이번 달 적립금" bind:value={typed} hint={typed ? '' : '비워 두면 0원'} /></div>
    <div class="flex flex-col gap-1">미보유 관심종목
      <Dropdown label="미보유 관심종목" {options} value={candidate} disabled={options.length === 1}
        onchange={(id) => { picked = id; view = null; failed = ''; }} class="min-h-9 border border-border" />
    </div>
    <div class="flex basis-full flex-wrap items-center gap-3">
      <label class="flex min-h-9 items-center gap-2">
        <input type="checkbox" bind:checked={onlyDeposit} /> 매도 없이 적립금만 배분
      </label>
      <button class="btn btn-primary" disabled={busy || !!moneyError(typed) || (onlyDeposit && !+depositKrw)}>{busy ? '계산 중…' : '미리 계산하기'}</button>
    </div>
  </fieldset>
  </form>
  <p class="mb-1 text-xs text-muted-foreground">미보유 관심종목은 목표 비중을 정한 자산에서만 선택할 수 있습니다. 선택하면 그 자산의 부족분은 해당 종목의 조회 시세로 계산합니다. 미보유 종목은 위험자산으로 봅니다.</p>
  <p class="text-xs text-muted-foreground">입력한 비율을 모든 종목의 거래대금에 적용합니다. 0이면 비용을 빼지 않습니다. 원화·달러는 평가 환율로 합치며 환전 비용과 양도소득세는 제외합니다.</p>
  {#if failed}<p class="mt-3 text-danger" role="alert">{failed}</p>{/if}
  {#if view}
    {#if view.decision.reason}<p class="notice mt-3">{view.decision.reason}</p>{/if}
    {#if plan}
      <div class="mt-4 space-y-3" data-testid="rebalance-result">
        {#if +depositKrw > 0}<p>이번 달 적립금 {krw(depositKrw)}원을 더한 뒤의 금액입니다.{onlyDeposit ? ' 기존 현금은 유지합니다.' : ''}</p>{/if}
        <div class="grid gap-2 rounded-lg bg-muted/60 p-3 tabular-nums @lg:grid-cols-2">
          <p>현금 {krw(plan.cashBeforeKrw)} → <strong>{krw(plan.cashAfterKrw)}원</strong></p>
          <p>수수료 {krw(plan.feesKrw)}원 · 세금 {krw(plan.taxKrw)}원</p>
          <p>총자산 {krw(plan.totalBeforeKrw)} → {krw(plan.totalAfterKrw)}원</p>
          {#if plan.capAfter}
            <p class={plan.capAfter.over ? 'text-warn' : ''}>조정 후 위험자산 {pct(plan.capAfter.riskyPct)} · 상한 {pct(plan.capAfter.capPct)}{plan.capAfter.over ? ' 초과' : ''}</p>
          {/if}
        </div>
        {const cap = $derived(beyond(view.capDecision.reason, view.decision.reason.split('\n')))}
        {#if cap}<p class="notice whitespace-pre-line">{cap}</p>{/if}
        <h4 class="font-medium">예상 매매</h4>
        <ul class="divide-y divide-border">
          {#each plan.trades as trade (trade.market + trade.code)}
            <li class="flex flex-wrap items-center justify-between gap-x-2 py-2 tabular-nums">
              <span class="min-w-24 flex-1">{trade.name}
                <span class="block text-xs text-muted-foreground">{trade.code} · 주당 {krw(trade.priceKrw)}원</span>
              </span>
              <span class="font-medium {trade.side === 'buy' ? 'text-up' : 'text-down'}">{trade.side === 'buy' ? '매수' : '매도'} {qty(trade.quantity)}주</span>
              <span class="w-28 text-right">{krw(trade.amountKrw)}원</span>
            </li>
          {:else}
            <li class="text-muted-foreground">조건에 맞는 매매가 없습니다.</li>
          {/each}
        </ul>
        <h4 class="font-medium">자산별 비중</h4>
        <ul class="divide-y divide-border">
          {#each plan.lines as line (line.id)}
            <li class="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2 tabular-nums">
              <span>{line.id === 'cash' ? '현금' : line.label} <OverLimit {data} id={line.id} /></span>
              <span>{pct(line.beforePct)} → <strong>{pct(line.afterPct)}</strong> <span class="ml-1 text-muted-foreground">목표 {pct(line.targetPct)}</span></span>
              {#if line.note}<span class="w-full text-xs text-muted-foreground">{line.note}</span>{/if}
            </li>
          {/each}
        </ul>
        <p class="text-xs text-muted-foreground">{onlyDeposit ? '목표 순서대로 적립금을 배분합니다.' : '초과분을 먼저 팔고 목표 순서대로 채웁니다.'} 같은 자산에서는 평가액이 큰 종목부터 계산하며 1배로 확인된 종목만 매수합니다.</p>
      </div>
    {/if}
  {/if}
</details>
