<script lang="ts">
  import type { RebalanceView } from '#lib/api/client.ts';
  import { krw, pct, qty } from '#lib/format.ts';
  import type { PortfolioStore } from './store.svelte.ts';

  let { store, account, snapshotId, version }: { store: PortfolioStore; account: string; snapshotId: string; version: number } = $props();
  let feePct = $state('0');
  let sellTaxPct = $state('0');
  let view = $state.raw<RebalanceView | null>(null);
  let failed = $state('');
  let busy = $state(false);
  const plan = $derived(view?.plan);

  async function preview(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    busy = true;
    view = null;
    failed = '';
    const r = await store.previewRebalance(account, snapshotId, version, { feePct, sellTaxPct });
    busy = false;
    view = r.view;
    failed = r.status === 409 ? '계좌나 목표가 바뀌었습니다. 계좌를 새로 받은 뒤 다시 계산하세요.' : r.error;
  }
</script>

<details class="card px-4 py-3" data-testid="rebalance">
  <summary class="cursor-pointer text-[15px] font-semibold tracking-tight">리밸런싱 미리보기</summary>
  <p class="mt-2 text-muted-foreground">저장한 목표에 맞춰 보유 종목을 몇 주씩 사고팔면 어떻게 달라지는지 계산합니다. 목표가 없는 자산은 0%로 계산하며 주문은 전송하지 않습니다.</p>
  <form class="my-3 flex flex-wrap items-end gap-3" onsubmit={preview} oninput={() => { view = null; failed = ''; }}>
    <label class="flex flex-col gap-1">매매 수수료율 (%)
      <input class="field w-32 tabular-nums" inputmode="decimal" required pattern={"[0-9]{1,2}([.][0-9]{1,4})?"} bind:value={feePct} disabled={busy} />
    </label>
    <label class="flex flex-col gap-1">매도세율 (%)
      <input class="field w-32 tabular-nums" inputmode="decimal" required pattern={"[0-9]{1,2}([.][0-9]{1,4})?"} bind:value={sellTaxPct} disabled={busy} />
    </label>
    <button class="btn btn-primary" disabled={busy}>{busy ? '계산 중…' : '미리 계산하기'}</button>
  </form>
  <p class="text-xs text-muted-foreground">입력한 비율을 모든 종목의 거래대금에 적용합니다. 0이면 비용을 빼지 않습니다. 원화·달러는 평가 환율로 합치며 환전 비용과 양도소득세는 제외합니다.</p>
  {#if failed}<p class="mt-3 text-danger" role="alert">{failed}</p>{/if}
  {#if view}
    {#if view.decision.reason}<p class="notice mt-3">{view.decision.reason}</p>{/if}
    {#if plan}
      <div class="mt-4 space-y-3" data-testid="rebalance-result">
        <div class="grid gap-2 rounded-lg bg-muted/60 p-3 tabular-nums @lg:grid-cols-2">
          <p>현금 {krw(plan.cashBeforeKrw)} → <strong>{krw(plan.cashAfterKrw)}원</strong></p>
          <p>수수료 {krw(plan.feesKrw)}원 · 세금 {krw(plan.taxKrw)}원</p>
          <p>총평가 {krw(plan.totalBeforeKrw)} → {krw(plan.totalAfterKrw)}원</p>
          {#if plan.capAfter}
            <p class={plan.capAfter.over ? 'text-warn' : ''}>조정 후 위험자산 {pct(plan.capAfter.riskyPct)} · 상한 {pct(plan.capAfter.capPct)}{plan.capAfter.over ? ' 초과' : ''}</p>
          {/if}
        </div>
        {#if view.capDecision.reason}<p class="notice">{view.capDecision.reason}</p>{/if}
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
              <span>{line.id === 'cash' ? '현금' : line.label}</span>
              <span>{pct(line.beforePct)} → <strong>{pct(line.afterPct)}</strong> <span class="ml-1 text-muted-foreground">목표 {pct(line.targetPct)}</span></span>
              {#if line.note}<span class="w-full text-xs text-muted-foreground">{line.note}</span>{/if}
            </li>
          {/each}
        </ul>
        <p class="text-xs text-muted-foreground">초과분을 먼저 팔고 목표 순서대로 채웁니다. 같은 자산에서는 평가액이 큰 종목부터 계산하며 1배로 확인된 종목만 매수합니다.</p>
      </div>
    {/if}
  {/if}
</details>
