<script lang="ts">
  import { onMount } from 'svelte';
  import AskForm from '#lib/agent/AskForm.svelte';
  import Run from '#lib/agent/Run.svelte';
  import { AgentStore } from '#lib/agent/store.svelte.ts';
  import type { Api, LearningView, LessonView } from '#lib/api/client.ts';
  import { OFFLINE, problemText, type PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import { keepFocus } from '#lib/ui/focus.ts';

  let { api, portfolio }: { api: Api; portfolio: PortfolioStore } = $props();
  // svelte-ignore state_referenced_locally -- a panel keeps its connection for life
  const agent = new AgentStore(api);
  let root: HTMLDivElement;
  let list = $state.raw<LearningView | null>(null);
  let lesson = $state.raw<LessonView | null>(null);
  let choice = $state<number | null>(null);
  let asked = $state<string[]>([]); // runs on this lesson, since it was opened
  let question = $state('');
  let failed = $state('');
  let busy = $state(false);

  const account = $derived(portfolio.data?.accountId ?? '');
  const hints = $derived(agent.runs.filter((r) => asked.includes(r.id)).toReversed());
  const live = $derived(hints.find((r) => r.state === 'running'));

  type Answer<T> = { data?: T; error?: { detail?: string; title?: string }; response: Response };
  async function ask<T>(request: () => Promise<Answer<T>>, take: (v: T) => void) {
    busy = true;
    failed = '';
    try {
      const { data, error, response } = await request();
      if (data) take(data);
      else failed = problemText(error, response);
    } catch {
      failed = OFFLINE;
    } finally {
      busy = false;
    }
  }
  const at = (id: string) => ({ params: { path: { id }, query: { accountId: account } } });
  const take = (v: LessonView) => (lesson = v);
  const read = () => ask(() => api.GET('/api/v1/learning'), (v) => (list = v));

  function open(id: string) {
    choice = null;
    asked = [];
    question = '';
    void keepFocus(root, ask(() => api.GET('/api/v1/learning/{id}', at(id)), take), '[data-back]'); // which also scrolls to the top
  }
  function back() {
    const { id } = lesson!;
    lesson = null;
    void keepFocus(root, read(), `[data-lesson="${id}"]`);
  }
  const explain = () => keepFocus(root, ask(() => api.POST('/api/v1/learning/{id}/read', at(lesson!.id)), (v) => (lesson = { ...v, result: lesson!.result })), '[data-text]');
  const answer = () =>
    keepFocus(root, ask(() => api.POST('/api/v1/learning/{id}/answer', { ...at(lesson!.id), body: { key: lesson!.question.key, choice: choice! } }), (v) => {
      lesson = v;
      choice = null;
    }), '[data-testid="lesson-result"]');
  async function hint() {
    const run = await agent.ask({ accountId: account, conversationId: hints[0]?.conversationId ?? '', question, topic: lesson!.id });
    if (!run || !lesson) return;
    asked.push(run.id);
    question = '';
    lesson = { ...lesson, helped: true };
  }

  onMount(() => {
    void read();
    void agent.open();
    return () => agent.close();
  });
</script>

<div bind:this={root} class="@container h-full overflow-y-auto p-4 text-[13px]">
  {#if failed || agent.failed}<p role="alert" class="card sticky top-0 z-10 mb-3 px-3 py-2 text-danger">{failed || agent.failed}</p>{/if}

  {#if lesson}
    {const l = $derived(lesson)}
    <button class="btn btn-outline mb-3" data-back onclick={back}>목록으로</button>
    <h2 class="text-base font-medium text-foreground">{l.title}</h2>
    <p class="mb-3 text-muted-foreground">{l.why}</p>

    {#if l.result}
      {const r = $derived(l.result)}
      <section class="card mb-3 px-4 py-3 outline-none" role="status" tabindex="-1" data-testid="lesson-result">
        <p class="font-medium text-foreground">{r.right ? '맞습니다' : '틀렸습니다'}</p>
        <p class="mt-1">{r.prompt}</p>
        <p class="mt-1 tabular-nums">고른 답 {r.chosen}{#if !r.right}{' '}· 맞는 답 <strong class="font-medium text-foreground">{r.answer}</strong>{/if}</p>
        <p class="mt-1 text-foreground tabular-nums">{r.working}</p>
        <p class="mt-2 text-xs text-muted-foreground">
          {#if r.helped}오늘 이미 설명이나 답을 보았으므로 연습으로 칩니다.{:else if l.state === 'known'}익힌 것으로 적었습니다.{:else}도움 없이 맞힌 날 {l.rightDays}일. {l.daysNeeded}일이 되면 익힌 것으로 칩니다.{/if}
          {l.nextDate}에 다시 풀어 보세요.
        </p>
        <button class="btn btn-outline mt-3" onclick={() => keepFocus(root, (lesson = { ...l, result: undefined }), 'form input')}>한 문제 더(연습)</button>
      </section>
    {:else}
      <form class="card mb-3 px-4 py-3" aria-label="문제" onsubmit={(e) => { e.preventDefault(); if (choice !== null && !busy) void answer(); }}>
        <fieldset>
          <legend class="text-foreground">{l.question.prompt}</legend>
          <p class="mt-1 mb-2 text-xs text-muted-foreground">{l.question.own ? '내 숫자: ' : ''}{l.question.basis}</p>
          <div class="flex flex-wrap gap-x-5 gap-y-1">
            {#each l.question.choices as c, i (c)}<label class="flex min-h-8 items-center gap-2 tabular-nums"><input type="radio" name="choice" value={i} bind:group={choice} />{c}</label>{/each}
          </div>
        </fieldset>
        <button type="submit" class="btn btn-primary mt-3" disabled={choice === null || busy}>답하기</button>
        {#if l.helped}<p class="mt-2 text-xs text-muted-foreground">오늘은 도움을 받았거나 이미 풀었으므로 연습으로 칩니다.</p>{/if}
      </form>
    {/if}

    {#if l.text}
      <section class="mb-4 outline-none" aria-label="설명" tabindex="-1" data-text><p class="leading-relaxed whitespace-pre-line text-foreground">{l.text}</p></section>
    {:else}
      <div class="mb-4 flex flex-wrap items-center gap-3">
        <button class="btn btn-outline" disabled={busy} onclick={explain}>설명 보기</button>
        {#if !l.helped}<span class="text-xs text-muted-foreground">먼저 풀어 보세요. 설명을 보면 오늘 답은 연습으로 칩니다.</span>{/if}
      </div>
    {/if}

    {#if account && agent.status}
      <section class="border-t border-border pt-3" aria-label="AI에게 묻기">
        {#if agent.status.invented}<p class="mb-2 text-xs text-warn">시험용으로 지어낸 답이 나옵니다.</p>{/if}
        {#each hints as run (run.id)}<Run {run} />{/each}
        {#if agent.status.ready || agent.status.running}
          <AskForm label="AI에게 묻기 (답 대신 힌트를 줍니다)" bind:question blocked={agent.busy || !!agent.status.running} onask={hint} onstop={live && (() => agent.cancel(live.id))} />
        {:else}<p class="text-xs text-muted-foreground">{agent.status.reason}</p>{/if}
      </section>
    {/if}
  {:else if list}
    <p class="mb-3 text-muted-foreground">내 계좌의 숫자로 풀어 봅니다. 도움 없이 맞힌 날이 {list.topics[0]?.daysNeeded}일이면 익힌 것으로 칩니다.</p>
    <ul data-testid="lessons">
      {#each list.topics as t (t.id)}
        <li>
          <button class="card mb-2 flex w-full flex-wrap items-start gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-muted" data-lesson={t.id} disabled={busy} onclick={() => open(t.id)}>
            <span class="min-w-0 grow basis-40"><span class="block font-medium text-foreground">{t.title}</span><span class="block text-muted-foreground">{t.why}</span></span>
            <span class="ml-auto text-right text-xs {t.due ? 'text-foreground' : 'text-muted-foreground'}">
              {t.state === 'new' ? '처음' : t.state === 'known' ? '익힘' : `배우는 중 ${t.rightDays}/${t.daysNeeded}일`}
              {#if t.state !== 'new'}<span class="block">{t.due ? '다시 풀 때' : `${t.nextDate}에 다시`}</span>{/if}
            </span>
          </button>
        </li>
      {/each}
    </ul>
  {:else if failed}
    <button class="btn btn-outline" onclick={read}>다시 시도</button>
  {:else}
    <p class="text-muted-foreground">불러오는 중…</p>
  {/if}
</div>
