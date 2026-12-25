<script lang="ts">
  import type { Portfolio, RiskView } from '#lib/api/client.ts';
  import { pct } from '#lib/format.ts';
  import Stat from '#lib/ui/Stat.svelte';
  import type { PortfolioStore } from './store.svelte.ts';

  let { store, data }: { store: PortfolioStore; data: Portfolio } = $props();
  let view = $state.raw<RiskView | null>(null);
  let failed = $state('');
  let retries = $state(0);

  // Again after a new read of the account: `data` is replaced each time.
  $effect(() => {
    void retries;
    void data.snapshotId;
    let stale = false;
    store.risk(data.accountId).then((r) => {
      if (!stale) [failed, view] = [r.error, r.view];
    });
    return () => (stale = true);
  });
  const r = $derived(view?.risk);
</script>

<section class="mb-3" aria-label="낙폭과 변동성" data-testid="risk">
  {#if failed}
    <p role="alert" class="mb-2 text-danger">낙폭을 읽지 못했습니다: {failed}</p>
    <button class="btn btn-outline" onclick={() => retries++}>다시 시도</button>
  {:else if !view}
    <p class="text-muted-foreground">낙폭을 계산하는 중…</p>
  {:else}
    {#if view.decision.reason}<p role="status" class="notice mb-2.5 whitespace-pre-line">{r ? '추정입니다. ' : '낙폭과 변동성을 계산하지 않았습니다. '}{view.decision.reason}</p>{/if}
    {#if r}
      <div class="grid gap-2.5 @md:grid-cols-3">
        <Stat label="지금 낙폭">
          <p class="text-lg font-semibold tracking-tight text-foreground tabular-nums" data-testid="drawdown">{pct(r.drawdownPct)}</p>
          <p class="text-xs text-muted-foreground tabular-nums">가장 높았던 {r.peakDate}과 비교</p>
        </Stat>
        <Stat label="가장 컸던 낙폭">
          <p class="text-lg font-semibold tracking-tight text-foreground tabular-nums">{pct(r.maxDrawdownPct)}</p>
          <p class="text-xs text-muted-foreground tabular-nums">{r.maxPeakDate ? `${r.maxPeakDate} → ${r.maxTroughDate}` : '내린 적 없음'}</p>
        </Stat>
        <Stat label="변동성 (한 해로 치면)">
          <p class="text-lg font-semibold tracking-tight text-foreground tabular-nums">{r.volatilityPct == null ? '계산 안 함' : pct(r.volatilityPct)}</p>
          <p class="text-xs text-muted-foreground">{r.volatilityPct == null ? '최근 90일에 기록이 스무 번 넘게 쌓이면 나옵니다' : '최근 90일 기록'}</p>
        </Stat>
      </div>
      <p class="mt-2 text-xs text-muted-foreground">
        {view.since}부터 {view.records}일 치 기록에서 넣고 뺀 돈을 빼고 계산했습니다. 지난 낙폭이 앞으로의 한도는 아닙니다. 더 크게 내릴 수 있습니다.
      </p>
    {/if}
  {/if}
</section>
