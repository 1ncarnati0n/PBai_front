<script lang="ts">
  import type { Portfolio, TargetsView } from '#lib/api/client.ts';
  import { krw, pct } from '#lib/format.ts';
  import Rebalance from './Rebalance.svelte';
  import Contribution from './Contribution.svelte';
  import type { PortfolioStore } from './store.svelte.ts';
  import TargetsForm from './TargetsForm.svelte';

  type Line = TargetsView['lines'][number];

  let { store, data }: { store: PortfolioStore; data: Portfolio } = $props();
  const STATE: Record<Line['state'], string> = { within: '폭 안', over: '많음', under: '모자람' };

  let view = $state.raw<TargetsView | null>(null);
  let failed = $state('');
  let retries = $state(0);
  let editing = $state(false);

  // Again whenever the portfolio is read again: `data` is replaced each time.
  $effect(() => {
    void retries;
    const account = data.accountId;
    let stale = false;
    store.targets(account).then((r) => {
      if (stale) return;
      failed = r.error;
      if (r.view) view = r.view;
    });
    return () => (stale = true);
  });

  const off = $derived(view?.lines.filter((l) => l.state !== 'within').length ?? 0);
</script>

{#if failed}
  <p role="alert" class="mb-2 text-danger">목표 비중을 읽지 못했습니다: {failed}</p>
  <button class="btn btn-outline" onclick={() => retries++}>다시 시도</button>
{:else if !view}
  <p class="text-muted-foreground">불러오는 중…</p>
{:else if editing || view.version === 0}
  <TargetsForm
    {store}
    {data}
    {view}
    onsaved={(v) => {
      view = v;
      editing = false;
    }}
    oncancel={view.version === 0 ? undefined : () => (editing = false)}
  />
{:else}
  <div class="flex flex-col gap-2.5" data-testid="targets">
    {#if view.cap.over}
      <p role="status" class="notice">
        이 목표대로면 위험자산이 금융자산의 {pct(view.cap.targetRiskyPct)}입니다. 투자 원칙의 상한 {pct(view.cap.capPct)}를 넘습니다.
      </p>
    {/if}
    <section class="card px-4 py-4">
      <header class="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 class="text-[15px] font-semibold tracking-tight">목표와 지금</h3>
        {#if view.decision.state !== 'withheld'}
          <span class="text-muted-foreground" data-testid="targets-off">{off ? `${off}개가 허용 폭 ${view.targets?.bandPct}%p를 벗어남` : `모두 허용 폭 ${view.targets?.bandPct}%p 안`}</span>
          {#if view.decision.state === 'estimated'}<span class="badge text-warn">추정</span>{/if}
        {/if}
        <button class="btn btn-outline ml-auto" onclick={() => (editing = true)}>목표 고치기</button>
      </header>
      {#if view.decision.state === 'withheld'}
        <p class="notice whitespace-pre-line">비교하지 않았습니다. {view.decision.reason}</p>
      {:else}
        <table class="grid-table @max-lg:[&_:is(td,th)]:px-1">
          <thead>
            <tr><th class="text-left">자산</th><th class="hidden text-right @xl:table-cell">평가(원)</th><th class="text-right">지금</th><th class="hidden text-right @lg:table-cell">목표</th><th class="text-right">차이</th></tr>
          </thead>
          <tbody>
            {#each view.lines as l (l.id)}
              <tr data-testid="target-{l.id}">
                <td class="wrap-anywhere">
                  {l.id === 'cash' ? '현금' : l.label}
                  {#if l.defensive}<span class="block text-xs text-muted-foreground">위험자산 상한 계산에서 제외</span>{/if}
                  {#if !l.targeted}<span class="block text-xs text-muted-foreground @lg:ml-1 @lg:inline">목표에 없음</span>{/if}
                  {#if l.grossPct == null}<span class="block text-xs text-muted-foreground">배수 모름</span>
                  {:else if l.grossPct !== l.currentPct}<span class="block text-xs text-muted-foreground tabular-nums">배수 반영 노출 {pct(l.grossPct)}</span>{/if}
                </td>
                <td class="hidden text-right tabular-nums @xl:table-cell">{krw(l.valueKrw)}</td>
                <td class="text-right whitespace-nowrap tabular-nums">{pct(l.currentPct)}<span class="block text-xs text-muted-foreground @lg:hidden">목표 {pct(l.targetPct)}</span></td>
                <td class="hidden text-right tabular-nums @lg:table-cell">{pct(l.targetPct)}</td>
                <td class="text-right whitespace-nowrap tabular-nums {l.state === 'within' ? 'text-muted-foreground' : 'text-warn'}">
                  {pct(l.driftPct, true)}p <span class="block text-xs @lg:ml-1 @lg:inline">{STATE[l.state]}</span>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    </section>
    {#if view.decision.state !== 'withheld'}
      {#key view}
        <Rebalance {store} account={view.accountId} snapshotId={data.snapshotId} version={view.version} />
      {/key}
      <Contribution {store} account={view.accountId} basis="{data.snapshotId} {view.version}" />
    {/if}
  </div>
{/if}
