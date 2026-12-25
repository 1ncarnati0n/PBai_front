<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { Api } from '#lib/api/client.ts';
  import { usd } from '#lib/format.ts';
  import type { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import AskForm from './AskForm.svelte';
  import Run from './Run.svelte';
  import { AgentStore, RESEARCH } from './store.svelte.ts';

  let { api, portfolio }: { api: Api; portfolio: PortfolioStore } = $props();
  const STARTERS = ['지금 내 계좌를 설명해 주세요', '목표에서 얼마나 벗어났나요?', '지금 가장 크게 위험한 것은 무엇인가요?'];

  // svelte-ignore state_referenced_locally -- a panel keeps its connection for life
  const agent = new AgentStore(api);
  let conversation = $state('');
  let question = $state('');
  let limit = $state('');
  let list = $state<HTMLElement>();

  const status = $derived(agent.status);
  const account = $derived(portfolio.data?.accountId ?? '');
  const thread = $derived(agent.runs.filter((r) => r.conversationId === conversation).toReversed());
  const other = $derived(!!thread.length && !!account && thread[0]?.accountId !== account);
  const past = $derived(agent.runs.filter((r) => r.id === r.conversationId && r.id !== conversation && r.topic !== RESEARCH));
  const limitOk = $derived(/^\d{1,4}(\.\d{1,2})?$/.test(limit.trim()));

  async function ask() {
    const run = await agent.ask({ accountId: account, conversationId: conversation, question, topic: '' });
    if (!run) return;
    conversation = run.conversationId;
    question = '';
    await tick();
    list?.lastElementChild?.scrollIntoView({ block: 'start' }); // room for the answer to grow into
  }

  onMount(() => {
    void agent.open().then(() => {
      limit = agent.status?.limitUsd ?? '';
      conversation = agent.runs.find((r) => r.id === agent.status?.running && r.topic !== RESEARCH)?.conversationId ?? '';
    });
    return () => agent.close();
  });
</script>

<div class="@container h-full overflow-y-auto p-4 text-[13px]">
  <p class="mb-3 text-muted-foreground">내 계좌에 대해 묻습니다. 숫자는 PBai가 계산한 것만 나오고, 종목 추천이나 주문은 하지 않습니다.</p>
  {#if agent.failed}
    <p role="alert" class="card sticky top-0 z-10 mb-3 px-3 py-2 text-danger">{agent.failed}</p>
    {#if !status}<button class="btn btn-outline mb-3" onclick={() => agent.open()}>다시 시도</button>{/if}
  {/if}

  {#if status}
    {#if status.invented}<p class="notice mb-3">시험용으로 지어낸 답입니다. AI를 부르지 않고 돈도 들지 않습니다.</p>{/if}

    <div bind:this={list}>{#each thread as run (run.id)}<Run {run} oncancel={() => agent.cancel(run.id)} />{/each}</div>

    {#if !status.ready && !status.running}<p class="notice mb-3" role="status">{status.reason}</p>{/if}
    {#if !account}
      <p class="mb-3 text-muted-foreground">계좌 기록이 있어야 물을 수 있습니다. 보유 화면에서 먼저 받으세요.</p>
    {:else if other}
      <p class="mb-3 text-muted-foreground">다른 계좌에서 나눈 대화입니다. 새 대화로 물어보세요.</p>
    {:else}
      {#if !thread.length}
        <div class="mb-3 flex flex-wrap gap-2" role="group" aria-label="질문 예">
          {#each STARTERS as s (s)}<button class="btn btn-outline" onclick={() => (question = s)}>{s}</button>{/each}
        </div>
      {/if}
      <AskForm label={thread.length ? '이어서 묻기' : '질문'} bind:question blocked={agent.busy || !!status.running || !status.ready} onask={ask} />
    {/if}
    {#if thread.length}<button class="btn btn-outline mt-3" onclick={() => (conversation = '')}>새 대화</button>{/if}

    <div class="mt-5 border-t border-border pt-3">
      {#if past.length}
        <details class="mb-2">
          <summary class="min-h-6 cursor-pointer">지난 대화 {past.length}</summary>
          <ul class="mt-1">
            {#each past as r (r.id)}
              <li><button class="min-h-8 w-full truncate rounded-lg px-2 text-left hover:bg-muted" onclick={() => (conversation = r.id)}><span class="mr-2 text-xs text-muted-foreground tabular-nums">{new Date(r.startedAt).toLocaleDateString('ko-KR')}</span>{r.question}</button></li>
            {/each}
          </ul>
        </details>
      {/if}
      <details class="mb-2">
        <summary class="min-h-6 cursor-pointer">이번 달 <span class="tabular-nums" data-testid="agent-spent">{usd(status.spentUsd)} / {usd(status.limitUsd)}</span>달러</summary>
        <form class="mt-2 mb-2 flex flex-wrap items-end gap-2" onsubmit={(e) => { e.preventDefault(); if (limitOk) void agent.setLimit(limit.trim()); }}>
          <label class="flex flex-col gap-1">한 달 한도(달러)<input class="field w-28" inputmode="decimal" bind:value={limit} /></label>
          <button type="submit" class="btn btn-outline" disabled={agent.busy || !limitOk || limit.trim() === status.limitUsd}>한도 저장</button>
        </form>
        <p class="text-xs text-muted-foreground">다음 호출이 한도를 넘을 수 있으면 부르지 않고 멈춥니다. 답을 받지 못한 호출은 가장 비쌀 때의 값으로 셉니다. 실제 청구 금액은 Anthropic Console에서 확인하세요.</p>
      </details>
      <details>
        <summary class="min-h-6 cursor-pointer">AI에 무엇이 나가나요?</summary>
        <ul class="mt-1 list-disc pl-5 text-xs text-muted-foreground">
          <li>나감: 질문, 종목과 전략 이름, 비중, 수익률, 날짜</li>
          <li>나가지 않음: 금액, 수량, 계좌번호, 내 이름. 질문에 쓴 금액도 가리고 보냅니다.</li>
          <li>답마다 "AI에 보낸 것"에서 보낸 글을 그대로 볼 수 있습니다.</li>
          {#if status.model && !status.invented}<li>모델은 {status.model}입니다. Anthropic은 보낸 글을 30일 동안 보관합니다.</li>{/if}
        </ul>
      </details>
    </div>
  {:else if !agent.failed}
    <p class="text-muted-foreground">불러오는 중…</p>
  {/if}
</div>
