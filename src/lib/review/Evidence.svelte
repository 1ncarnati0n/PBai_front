<script lang="ts">
  import { onMount } from 'svelte';
  import type { Api, Chart, InvestmentNote, Portfolio } from '#lib/api/client.ts';
  import { krw, money, pct, qty, when } from '#lib/format.ts';
  import { sameSecurity } from '#lib/watchlist/store.svelte.ts';
  import Trace from './Trace.svelte';

  let { api, note }: { api: Api; note: InvestmentNote } = $props();
  let bars = $state.raw<Chart>();
  let account = $state.raw<Portfolio>();
  let failed = $state(false);
  onMount(() => {
    const ctrl = new AbortController();
    const signal = ctrl.signal;
    Promise.all([
      api.GET('/api/v1/bar-sets/{id}/chart', { params: { path: { id: note.barSetId }, query: { limit: 60 } }, signal }),
      api.GET('/api/v1/snapshots/{id}/analytics', { params: { path: { id: note.snapshotId } }, signal })
    ]).then(([chart, snapshot]) => {
      if (!chart.data || !snapshot.data) failed = true;
      bars = chart.data;
      account = snapshot.data;
    }).catch(() => { failed = true; });
    return () => ctrl.abort();
  });
  const last = $derived(bars?.bars.at(-1));
  const held = $derived(account?.holdings.find((h) => sameSecurity(h, note)));
  const hidden = $derived(account?.hidden.holdings.find((h) => sameSecurity(h, note))); // it has no weight
</script>

<div class="mt-3 rounded-lg bg-muted/60 px-3 py-2 text-xs tabular-nums">
  {#if bars && account && last}
    <p>{bars.code} · {bars.adjusted ? '수정주가' : '원가격'} · {last.date} {last.finished ? '종가' : '미완성 봉'} {money(last.close, bars.currency)}</p>
    <Trace label="기록 당시 일봉 추이" values={bars.bars.map((b) => b.close)} />
    <p class="text-muted-foreground">{bars.bars[0]?.date} ~ {last.date} · {bars.bars.length}거래일</p>
    <p class="mt-2">{#if held}당시 {qty(held.quantity)}주 보유 · 비중 {pct(held.portfolioWeightPct)}{:else if hidden}당시 {qty(hidden.quantity)}주 보유 (숨긴 종목){:else}당시 보유하지 않음{/if}</p>
    <p>{account.accountMasked} · 당시 총자산 {krw(account.totalKrw)}원 {account.quality.totalsComplete ? '' : '(부분 합계)'} {account.hidden.holdings.length ? '(숨긴 종목 제외)' : ''}</p>
    <p class="text-muted-foreground">계좌 조회 {when(account.asOf)} {account.quality.fxEstimated ? '· 추정 환율' : ''}</p>
  {:else if failed}저장 당시 자료를 열지 못했습니다.{:else}당시 자료를 불러오는 중…{/if}
</div>
