<script lang="ts">
  import { tick } from 'svelte';
  import type { Portfolio, TargetsView } from '#lib/api/client.ts';
  import { beyond, krw, pct } from '#lib/format.ts';
  import Rebalance from './Rebalance.svelte';
  import Contribution from './Contribution.svelte';
  import OverLimit from './OverLimit.svelte';
  import type { PortfolioStore } from './store.svelte.ts';
  import { missing, toTargetDraft } from './targets.ts';
  import TargetsForm from './TargetsForm.svelte';

  type Line = TargetsView['lines'][number];

  let { store, data }: { store: PortfolioStore; data: Portfolio } = $props();
  const STATE: Record<Line['state'], string> = { within: '폭 안', over: '많음', under: '모자람' };

  let view = $state.raw<TargetsView | null>(null);
  let failed = $state('');
  let retries = $state(0);
  let opener = $state<HTMLButtonElement>();

  // Again whenever the portfolio is read again: `data` is replaced each time.
  $effect(() => {
    void retries;
    const account = data.accountId;
    let stale = false;
    store.targets(account).then((r) => {
      if (stale) return;
      failed = r.error;
      if (!r.view) return;
      view = r.view;
      const draft = store.targetDraft;
      if (draft?.typed) draft.rows.push(...missing(draft.rows, data)); // bought since the form was opened
      else if (draft || view.version === 0) store.targetDraft = toTargetDraft(view, data); // version 0: nothing to show but the form
    });
    return () => (stale = true);
  });

  async function edit() {
    store.targetDraft = toTargetDraft(view!, data);
    await tick();
    document.getElementById('targets-form')?.focus(); // the button that opened it is gone
  }
  async function close() {
    store.targetDraft = null;
    await tick();
    opener?.focus();
  }

  // What is worked out below holds for exactly this.
  const basis = $derived(JSON.stringify([data.snapshotId, view?.version, view?.lines]));
  const off = $derived(view?.lines.filter((l) => l.state !== 'within').length ?? 0);
</script>

{#if failed}
  <p role="alert" class="mb-2 text-danger">목표 비중을 읽지 못했습니다{view ? '. 아래는 이전 값입니다' : ''}: {failed}</p>
  <button class="btn btn-outline mb-3" onclick={() => retries++}>다시 시도</button>
{/if}
{#if !view}
  {#if !failed}<p class="text-muted-foreground">불러오는 중…</p>{/if}
{:else if store.targetDraft}
  <TargetsForm
    {store}
    {data}
    {view}
    bind:draft={store.targetDraft}
    onsaved={(v) => {
      view = v;
      void close();
    }}
    onstale={() => retries++}
    oncancel={view.version === 0 ? undefined : close}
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
        <button bind:this={opener} class="btn btn-outline ml-auto" onclick={edit}>목표 고치기</button>
      </header>
      {#if view.decision.state === 'withheld'}
        <p class="notice whitespace-pre-line">비교하지 않았습니다. {beyond(view.decision.reason, data.quality.notices)}</p>
      {:else}
        <table class="grid-table @max-lg:[&_:is(td,th)]:px-1">
          <thead>
            <tr><th class="text-left">자산</th><th class="hidden text-right @xl:table-cell">평가(원)</th><th class="text-right">지금</th><th class="hidden text-right @lg:table-cell">목표</th><th class="text-right">차이</th></tr>
          </thead>
          <tbody>
            {#each view.lines as l (l.id)}
              <tr data-testid="target-{l.id}">
                <td class="wrap-anywhere">
                  {l.id === 'cash' ? '현금' : l.label} <OverLimit {data} id={l.id} />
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
      <Rebalance {store} {data} targets={view} {basis} />
      <Contribution {store} {data} account={view.accountId} {basis} />
    {/if}
  </div>
{/if}
