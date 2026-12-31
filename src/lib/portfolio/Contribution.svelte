<script lang="ts">
  import type { ContributionView, Portfolio } from '#lib/api/client.ts';
  import { krw, pct } from '#lib/format.ts';
  import { digits, moneyError } from '#lib/principles/draft.ts';
  import MoneyField from '#lib/principles/MoneyField.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import OverLimit from './OverLimit.svelte';
  import type { PortfolioStore } from './store.svelte.ts';

  // `basis` changes when the snapshot, the targets or the groups do, and asks again.
  let { store, data, account, basis }: { store: PortfolioStore; data: Portfolio; account: string; basis: string } = $props();
  const SOURCES = [{ id: 'deposit', label: '새로 넣을 돈' }, { id: 'cash', label: '계좌에 있는 현금' }] as const;

  let source = $state<'deposit' | 'cash'>('deposit');
  let typed = $state('');
  let view = $state.raw<ContributionView | null>(null);
  let failed = $state('');
  const amount = $derived(moneyError(typed) ? '' : digits(typed).replace(/^0+/, ''));

  $effect(() => {
    void basis;
    const ask = { amount, source };
    view = null;
    failed = '';
    if (!ask.amount) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const r = await store.contribution(account, ask.amount, ask.source);
      if (stale) return;
      view = r.view;
      failed = r.error;
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  });
</script>

<section class="card flex flex-col gap-3 px-4 py-4" data-testid="contribution">
  <div>
    <h3 class="text-[15px] font-semibold tracking-tight">이번에 넣을 돈 나누기</h3>
    <p class="mt-0.5 text-muted-foreground">목표보다 모자란 자산에만 나눕니다. 팔라고 하지 않고, 주문도 내지 않습니다.</p>
  </div>
  <div class="flex flex-wrap items-start gap-x-4 gap-y-3">
    <div class="w-60 max-w-full"><MoneyField label="금액" bind:value={typed} /></div>
    <div class="flex flex-col items-start gap-1"><span>돈이 있는 곳</span><Segmented label="돈이 있는 곳" options={SOURCES} bind:value={source} /></div>
  </div>
  <div aria-live="polite" class="flex flex-col gap-3 empty:hidden">
    {#if failed}
      <p class="text-danger">{failed}</p>
    {:else if view?.decision.state === 'withheld'}
      <p class="notice whitespace-pre-line">나누지 않았습니다. {view.decision.reason}</p>
    {:else if view?.contribution}
      {const c = $derived(view.contribution)}
      <table class="grid-table">
        <thead><tr><th class="text-left">자산</th><th class="text-right">넣을 금액</th><th class="hidden text-right @lg:table-cell">비중</th><th class="hidden text-right @lg:table-cell">목표</th></tr></thead>
        <tbody>
          {#each c.buys as b (b.id)}
            <tr>
              <td>{b.label} <OverLimit {data} id={b.id} /><span class="block text-xs whitespace-nowrap text-muted-foreground tabular-nums @lg:hidden">{pct(b.beforePct)} → {pct(b.afterPct)}<br />목표 {pct(b.targetPct)}</span></td>
              <td class="text-right font-medium tabular-nums">{krw(b.amountKrw)}원</td>
              <td class="hidden text-right whitespace-nowrap tabular-nums @lg:table-cell">{pct(b.beforePct)} → {pct(b.afterPct)}</td>
              <td class="hidden text-right tabular-nums @lg:table-cell">{pct(b.targetPct)}</td>
            </tr>
          {/each}
          <tr>
            <td>현금으로 남김</td>
            <td class="text-right font-medium tabular-nums" data-testid="contribution-cash">{krw(c.cashKrw)}원</td>
            <td class="hidden @lg:table-cell"></td>
            <td class="hidden @lg:table-cell"></td>
          </tr>
        </tbody>
      </table>
      {#if c.heldBackKrw !== '0'}
        <p class="notice">그중 {krw(c.heldBackKrw)}원은 사면 투자 원칙의 위험자산 상한을 넘어서 현금으로 남겼습니다.</p>
      {:else if view.capDecision.state === 'withheld'}
        <details class="notice">
          <summary>투자 원칙의 위험자산 상한을 넘는지는 확인하지 못했습니다.</summary>
          <p class="mt-1 whitespace-pre-line">{view.capDecision.reason}</p>
        </details>
      {/if}
      <p class="text-xs text-muted-foreground">모자란 금액에 비례해 나눴습니다. 수수료와 세금, 한 주 가격은 넣지 않았습니다.</p>
    {/if}
  </div>
</section>
