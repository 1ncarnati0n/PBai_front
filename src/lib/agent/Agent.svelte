<script lang="ts">
  import { onMount, tick, type Snippet } from 'svelte';
  import { usd } from '#lib/format.ts';
  import type { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import Dropdown from '#lib/ui/Dropdown.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import AskForm from './AskForm.svelte';
  import Run from './Run.svelte';
  import { STARTERS, STARTERS_ON, type Screen } from './screen.ts';
  import { RESEARCH, type AgentStore } from './store.svelte.ts';

  // `actions` stand at the end of the header. `focus`: see AskForm.
  let { agent, portfolio, screen, actions, focus }: { agent: AgentStore; portfolio: PortfolioStore; screen?: Screen; actions?: Snippet; focus?: boolean } = $props();
  let limit = $state('');
  let list = $state<HTMLElement>();
  let composer = $state<HTMLElement>();
  const uid = $props.id();

  const status = $derived(agent.status);
  const account = $derived(portfolio.data?.accountId ?? '');
  const thread = $derived(agent.runs.filter((r) => r.conversationId === agent.conversation).toReversed());
  const live = $derived(thread.find((r) => r.state === 'running'));
  // Not merely `running && !live`: the status hears of an answer a moment after the thread does.
  const elsewhere = $derived(!!status?.running && !thread.some((r) => r.id === status.running));
  const other = $derived(!!thread.length && !!account && thread[0]?.accountId !== account);
  const past = $derived(agent.runs.filter((r) => r.id === r.conversationId && r.id !== agent.conversation && r.topic !== RESEARCH));
  const starters = $derived((screen && STARTERS_ON[screen.on.name]) || STARTERS);
  const limitOk = $derived(/^\d{1,4}(\.\d{1,2})?$/.test(limit.trim()));

  // To the top, which leaves room for the answer to grow into.
  const showLast = (thread: HTMLElement) => thread.lastElementChild?.scrollIntoView({ block: 'start' });

  async function ask() {
    const run = await agent.ask({ accountId: account, conversationId: agent.conversation, question: agent.question, topic: '', screen: agent.withScreen ? screen?.on : undefined });
    if (!run) return;
    agent.conversation = run.conversationId;
    agent.question = '';
    await tick();
    if (list) showLast(list);
  }

  // Only filled in, since asking costs money. A phone would open its keyboard over the answer.
  function suggest(s: string) {
    agent.question = s;
    if (matchMedia('(pointer: fine)').matches) composer?.querySelector('textarea')?.focus();
  }

  onMount(() => void agent.open().then(() => (limit = agent.status?.limitUsd ?? '')));
</script>

{#snippet more()}
  {#if screen}
    <span class="flex w-full"
      ><button
        type="button"
        class="btn max-w-full justify-start px-1.5 text-xs font-normal {agent.withScreen ? '' : 'text-muted-foreground line-through'}"
        aria-label="보고 있는 화면 함께 보내기: {screen.label}"
        title="질문할 때 이 화면을 함께 보냅니다. 누르면 켜고 끕니다"
        aria-pressed={agent.withScreen}
        onclick={() => (agent.withScreen = !agent.withScreen)}><Icon name={agent.withScreen ? 'eye' : 'hidden'} size={14} /><span class="truncate">{screen.label}</span></button
      ></span
    >
  {/if}
  <button type="button" class="btn px-1.5 text-xs font-normal text-muted-foreground" popovertarget="{uid}-cost"><span>이번 달 <span class="tabular-nums" data-testid="agent-spent">{usd(status!.spentUsd)} / {usd(status!.limitUsd)}</span>달러</span></button>
  <button type="button" class="btn px-1.5 text-xs font-normal text-muted-foreground" popovertarget="{uid}-sent">AI에 무엇이 나가나요?</button>
{/snippet}

<div class="flex h-full min-h-0 flex-col text-[13px]" data-agent>
  {#if status}
    <header class="flex h-11 shrink-0 items-center gap-1 border-b border-border pr-2 pl-4">
      <h2 class="min-w-0 flex-1 truncate font-medium text-foreground">{thread[0]?.question ?? '새 대화'}</h2>
      {#if thread.length}<button class="btn w-8 px-0" aria-label="새 대화" title="새 대화" onclick={() => (agent.conversation = '')}><Icon name="plus" /></button>{/if}
      <span title="지난 대화"><Dropdown label="지난 대화" icon="history" align="end" class="[&>span]:sr-only" options={past.map((r) => ({ id: r.id, label: r.question }))} onchange={(id) => (agent.conversation = id)}>
        {#snippet option(id)}
          {const r = $derived(past.find((r) => r.id === id))}
          <span class="w-60 truncate">{r?.question}</span><span class="text-muted-foreground tabular-nums">{r && new Date(r.startedAt).toLocaleDateString('ko-KR')}</span>
        {/snippet}
      </Dropdown></span>
      {@render actions?.()}
    </header>

    <div class="flex min-h-0 flex-1 flex-col overflow-y-auto">
      {#if thread.length}
        <div class="[container-type:size] min-h-40 flex-1 overflow-y-auto overscroll-contain px-4 [scrollbar-width:thin]">
          <!-- The last of several is tall enough to rise to the top. -->
          {#key agent.conversation}<div bind:this={list} {@attach showLast} class="mx-auto max-w-2xl">{#each thread as run, n (run.id)}<div class="pt-5 {n && n === thread.length - 1 ? 'min-h-[100cqh]' : ''}"><Run {run} /></div>{/each}</div>{/key}
        </div>
      {/if}

      <div class="w-full shrink-0 px-4 py-3 {thread.length ? '' : 'my-auto'}">
        <div bind:this={composer} class="mx-auto max-w-2xl">
          {#if agent.failed}<p role="alert" class="mb-2 text-danger">{agent.failed}</p>{/if}
          {#if !thread.length}<p class="mb-3 text-muted-foreground">AI가 보고 있는 화면과 내 계좌에 대해 답합니다. 숫자는 PBai가 계산한 것만 나오고, 종목 추천이나 주문은 하지 않습니다.</p>{/if}
          {#if status.invented}<p class="mb-2 text-xs text-warn">시험용으로 지어낸 답입니다. AI를 부르지 않고 돈도 들지 않습니다.</p>{/if}
          {#if elsewhere}
            <p class="mb-2 text-muted-foreground" role="status">AI가 다른 일을 하고 있습니다. 끝나면 물을 수 있습니다.</p>
          {:else if !status.ready && !status.running}
            <p class="notice mb-2" role="status">{status.reason}</p>
          {/if}
          {#if !account}
            <p class="text-muted-foreground">계좌 기록이 있어야 물을 수 있습니다. 보유 화면에서 먼저 받으세요.</p>
          {:else if other}
            <p class="text-muted-foreground">다른 계좌에서 나눈 대화입니다. 새 대화로 물어보세요.</p>
          {:else}
            <AskForm
              label={thread.length ? '이어서 묻기' : '내 계좌에 대해 물어보세요'}
              bind:question={agent.question}
              {focus}
              blocked={agent.busy || !!status.running || !status.ready}
              onask={ask}
              onstop={live && (() => agent.cancel(live.id))}
              children={more}
            />
            {#if !thread.length}
              <div class="mt-2" role="group" aria-label="질문 예">
                {#each starters as [icon, s] (s)}<button class="flex min-h-9 w-full items-center gap-2.5 rounded-lg px-3.5 text-left text-foreground/85 hover:bg-muted hover:text-foreground" onclick={() => suggest(s)}><Icon name={icon} size={15} class="text-muted-foreground" />{s}</button>{/each}
              </div>
            {/if}
          {/if}
        </div>
      </div>
    </div>

    <div id="{uid}-cost" popover="auto" class="info m-auto w-80 max-w-[calc(100vw-1rem)] rounded-xl border border-border bg-popover p-4 text-foreground">
      <form class="mb-2 flex items-end gap-2" onsubmit={(e) => { e.preventDefault(); if (limitOk) void agent.setLimit(limit.trim()); }}>
        <label class="flex min-w-0 flex-1 flex-col gap-1">한 달 한도(달러)<input class="field w-full" inputmode="decimal" bind:value={limit} /></label>
        <button type="submit" class="btn btn-outline" disabled={agent.busy || !limitOk || limit.trim() === status.limitUsd}>한도 저장</button>
      </form>
      <p class="text-xs text-muted-foreground">다음 호출이 한도를 넘을 수 있으면 부르지 않고 멈춥니다. 답을 받지 못한 호출은 가장 비쌀 때의 값으로 셉니다. 실제 청구 금액은 Anthropic Console에서 확인하세요.</p>
    </div>
    <div id="{uid}-sent" popover="auto" class="info m-auto w-80 max-w-[calc(100vw-1rem)] rounded-xl border border-border bg-popover p-4 text-foreground">
      <ul class="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
        <li>나감: 질문, 보고 있는 화면의 이름, 종목과 전략 이름, 비중, 수익률, 날짜</li>
        <li>나가지 않음: 금액, 수량, 계좌번호, 내 이름. 질문에 쓴 금액도 가리고 보냅니다.</li>
        <li>답마다 "AI에 보낸 것"에서 보낸 글을 그대로 볼 수 있습니다.</li>
        {#if status.model && !status.invented}<li>모델은 {status.model}입니다. Anthropic은 보낸 글을 30일 동안 보관합니다.</li>{/if}
      </ul>
    </div>
  {:else if agent.failed}
    <div class="p-4">
      <p role="alert" class="mb-3 text-danger">{agent.failed}</p>
      <button class="btn btn-outline" onclick={() => agent.open()}>다시 시도</button>
    </div>
  {:else}
    <p class="p-4 text-muted-foreground">불러오는 중…</p>
  {/if}
</div>

<style>
  /* Above the button that opens it, and kept inside a narrow screen. */
  @supports (position-area: top) {
    .info {
      inset: auto;
      position-area: top span-all;
      justify-self: anchor-center;
      position-try-fallbacks: flip-block;
      margin: 6px 8px;
    }
  }
</style>
