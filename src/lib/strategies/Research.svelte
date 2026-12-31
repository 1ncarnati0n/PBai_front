<script lang="ts">
  import { onMount } from 'svelte';
  import { AgentStore } from '#lib/agent/store.svelte.ts';
  import type { Api, Candidate, Research } from '#lib/api/client.ts';
  import { describe } from '#lib/backtest/draft.ts';
  import { day, usd } from '#lib/format.ts';
  import { OFFLINE, problemText } from '#lib/portfolio/store.svelte.ts';

  // Papers the server gathers, and strategies the agent draws from them. It only proposes: registering is the user's.
  let { api, blocked, onuse }: { api: Api; blocked: boolean; onuse: (c: Candidate) => void } = $props();
  // svelte-ignore state_referenced_locally -- a panel keeps its connection for life
  const agent = new AgentStore(api);
  let view = $state.raw<Research | null>(null);
  let failed = $state('');
  let busy = $state('');
  let ref = $state('');
  let note = $state('');
  let runId = $state('');

  const run = $derived(agent.runs.find((r) => r.id === runId));
  const searching = $derived(run?.state === 'running');
  const passed = $derived(view?.candidates.filter((c) => !c.problems.length) ?? []);
  const latest = $derived(passed.filter((c) => c.runId === view?.candidates[0]?.runId));
  const older = $derived(passed.filter((c) => c.runId !== view?.candidates[0]?.runId));
  const screened = $derived(view?.candidates.filter((c) => c.problems.length) ?? []);
  const KIND = { journal: '심사를 거친 논문', preprint: '심사 전 논문', book: '책', other: '그 밖', '': '' } as const;

  type Answer = { data?: Research; error?: { detail?: string; title?: string }; response: Response };
  async function ask(what: string, request: () => Promise<Answer>): Promise<boolean> {
    busy = what;
    failed = '';
    try {
      const { data, error, response } = await request();
      if (data) view = data;
      else failed = problemText(error, response);
      return !!data;
    } catch {
      failed = OFFLINE;
      return false;
    } finally {
      busy = '';
    }
  }
  const decisions = { study: '추가 검토', hold: '보류', discard: '기각' } as const;
  async function review(id: string, form: HTMLFormElement, verdict: keyof typeof decisions) {
    const reason = String(new FormData(form).get('reason') ?? '').trim();
    if (!busy && reason && await ask('review', () => api.POST('/api/v1/research/candidates/{id}/reviews', { params: { path: { id } }, body: { verdict, reason } }))) form.reset();
  }
  export const read = () => ask('read', () => api.GET('/api/v1/research'));

  async function search() {
    const started = await agent.propose();
    if (started) runId = started.id;
  }
  async function add() {
    if (await ask('add', () => api.POST('/api/v1/research/papers', { body: { ref, note } }))) ref = note = '';
  }

  // A search goes on in the server; what it found is read when it ends.
  let seen = '';
  $effect(() => {
    if (!run || run.state === 'running' || seen === run.id) return;
    seen = run.id;
    void read();
  });
  onMount(() => {
    void read();
    void agent.refresh().then(async () => {
      if (!agent.status?.running) return;
      await agent.open();
      if (agent.runs.some((r) => r.id === agent.status?.running && r.topic === 'research')) runId = agent.status.running;
    });
    return () => agent.close();
  });
</script>

<!-- Each stays whole where it fits: a browser breaks a date at its hyphens. -->
{#snippet facts(parts: (string | false | undefined)[])}
  <span class="text-xs text-muted-foreground">{#each parts.filter(Boolean) as part, i}{i ? ' · ' : ''}<span class="inline-block">{part}</span>{/each}</span>
{/snippet}

{#snippet cites(c: Candidate)}
  <ul class="mt-2 flex flex-col gap-2" aria-label="인용한 자료">
    {#each c.citations as x, i (i)}
      <li class="border-l-2 border-border pl-3">
        {#if x.found}<a class="text-foreground underline" href={x.url} target="_blank" rel="noreferrer">{x.title}</a>{:else}<span>{x.title}</span>{/if}
        {@render facts([x.venue, x.date, KIND[x.kind]])}
        <q class="mt-0.5 block text-muted-foreground">{x.quote}</q>
        {#if x.fromNote}<span class="text-xs text-warn">초록이 아니라 내가 적은 메모에서 옮긴 문장입니다</span>{/if}
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet candidate(c: Candidate)}
  <article class="mt-3 rounded-lg border border-border p-3" aria-label={c.name}>
    <h3 class="font-medium text-foreground">{c.name} <span class="ml-1 text-xs font-normal text-muted-foreground tabular-nums">{day(c.at)}</span></h3>
    <p class="mt-1 tabular-nums">{describe(c.spec)}</p>
    {#if c.triedBefore}<p class="mt-1 text-xs text-warn">같은 규칙을 이미 백테스트한 적이 있습니다.</p>{/if}
    {#if c.preprintOnly}<p class="mt-1 text-xs text-warn">심사를 거친 자료가 없습니다.</p>{/if}
    <dl class="mt-2 grid gap-x-4 gap-y-1.5 @md:grid-cols-[7rem_1fr] [&_dt]:text-muted-foreground">
      <dt>통할 까닭</dt><dd>{c.hypothesis}</dd>
      <dt>통하지 않을 까닭</dt><dd>{c.against}</dd>
    </dl>
    {@render cites(c)}
    <details class="mt-3">
      <summary class="cursor-pointer">판단 기록 {c.reviews.length}건{c.reviews[0] ? ' · ' + decisions[c.reviews[0].verdict] : ''}</summary>
      {#each c.reviews as r}
        <p class="mt-2 break-words"><span class="text-muted-foreground">{day(r.at)} · {decisions[r.verdict]}</span> {r.reason}</p>
      {/each}
      <form class="mt-3 flex flex-wrap items-center gap-2" onsubmit={(e) => {
        e.preventDefault();
        if (e.submitter instanceof HTMLButtonElement) void review(c.id, e.currentTarget, e.submitter.value as keyof typeof decisions);
      }}>
        <input name="reason" class="field min-h-9 min-w-32 flex-1" aria-label="판단 근거" placeholder="근거를 적어 주세요" required maxlength="500" />
        {#each Object.entries(decisions) as [key, label] (key)}
          <button type="submit" class="btn btn-outline" value={key} disabled={!!busy}>{label}</button>
        {/each}
      </form>
      <p class="mt-1 text-xs text-muted-foreground">기록은 AI에 보내지 않으며 전략 설정을 바꾸지 않습니다.</p>
    </details>
    {#if c.strategyId}<p class="mt-3 text-muted-foreground">전략으로 적어 두었습니다.</p>
    {:else}<button class="btn btn-outline mt-3" disabled={blocked} onclick={() => onuse(c)}>전략 양식으로 옮기기</button>{/if}
  </article>
{/snippet}

<section class="card mb-3 px-4 py-3" aria-labelledby="research" data-testid="research">
  <h2 id="research" class="font-medium text-foreground">연구에서 찾은 후보</h2>
  <p class="mt-1 text-muted-foreground">새 논문은 PBai가 매주 모읍니다. AI는 누를 때만 읽고 후보를 냅니다. 발표된 전략은 발표 뒤 수익이 크게 줄곤 하니, 후보가 있어도 바꾸지 않는 것이 기본입니다.</p>
  {#if failed || agent.failed}<p role="alert" class="mt-2 text-danger">{failed || agent.failed}</p>{/if}

  {#if view}
    {#if agent.status?.invented}<p class="notice mt-2">시험용으로 지어낸 후보입니다. AI를 부르지 않고 돈도 들지 않습니다.</p>{/if}
    <div class="mt-3 flex flex-wrap items-center gap-3">
      {#if searching}
        <span role="status">자료를 읽는 중… 몇 분 걸릴 수 있습니다</span>
        <button class="btn btn-outline" onclick={() => agent.cancel(runId)}>멈추기</button>
      {:else}
        <button class="btn btn-outline" disabled={!!busy || agent.busy || !view.reading || !agent.status?.ready} onclick={search}>{view.reading ? `새 자료 ${view.reading}개에서 후보 찾기` : '후보 찾기'}</button>
        {#if agent.status}
          <span class="text-xs text-muted-foreground">
            {#if !agent.status.ready}{agent.status.reason}{:else if !view.reading}새로 읽을 자료가 없습니다{:else}이번 달 <span class="tabular-nums">{usd(agent.status.spentUsd)} / {usd(agent.status.limitUsd)}</span>달러{/if}
          </span>
        {/if}
      {/if}
    </div>
    {#if run && !searching}
      <p class="mt-2 {run.state === 'done' ? '' : 'text-warn'}" role="status">{run.state === 'done' ? run.answer.map((s) => s.text).join('') : run.reason}</p>
    {/if}
    {#if view.lastNone}<p class="mt-2">지난번에는 후보가 없었습니다. <span class="text-muted-foreground">AI가 적은 까닭: {view.lastNone}</span></p>{/if}

    {#if view.evaluations.length}
      <details class="mt-3">
        <summary class="cursor-pointer">모델별 후보 검증 결과</summary>
        {#each view.evaluations as e}
          <p class="mt-2 tabular-nums">{e.invented ? '모의 · ' : ''}{e.model} · 후보 {e.total}개 중 출처와 규칙 통과 {e.passed}개 · 판단 기록 {e.reviewed}개 · 전략 등록 {e.registered}개</p>
        {/each}
        <p class="mt-1 text-xs text-muted-foreground">모델을 기록한 최종 후보만 집계합니다. 수익률과 논문 해석의 정확성은 별도로 확인하세요.</p>
      </details>
    {/if}
    {#each latest as c (c.id)}{@render candidate(c)}{/each}
    {#if passed.length}<p class="mt-2 text-xs text-muted-foreground">자료가 실제로 있고 문장이 그대로 있는지까지 확인했습니다. AI가 그 뜻을 맞게 읽었는지는 확인하지 못하니 원문을 보세요.</p>{/if}

    {#if older.length}
      <details class="mt-3">
        <summary class="min-h-6 cursor-pointer">지난 후보 {older.length}</summary>
        {#each older as c (c.id)}{@render candidate(c)}{/each}
      </details>
    {/if}
    {#if screened.length}
      <details class="mt-3">
        <summary class="min-h-6 cursor-pointer">걸러진 후보 {screened.length}</summary>
        {#each screened as c (c.id)}
          <article class="mt-2 rounded-lg border border-border p-3" aria-label={c.name}>
            <h3 class="text-foreground">{c.name} <span class="ml-1 text-xs text-muted-foreground tabular-nums">{day(c.at)}</span></h3>
            <ul class="mt-1 list-disc pl-5 text-warn">{#each c.problems as p (p)}<li>{p}</li>{/each}</ul>
          </article>
        {/each}
      </details>
    {/if}

    <details class="mt-3">
      <summary class="min-h-6 cursor-pointer">모은 자료 {view.total}{#if view.unread}{' '}· 안 읽음 {view.unread}{/if}</summary>
      <div class="mt-2 flex flex-wrap items-center gap-3">
        <button class="btn btn-outline" disabled={!!busy} onclick={() => ask('look', () => api.POST('/api/v1/research/refresh'))}>{busy === 'look' ? '찾는 중…' : '지금 새 논문 찾기'}</button>
        <span class="text-xs text-muted-foreground">무료{#if view.lookedAt}{' '}· 마지막 {day(view.lookedAt)}{/if}</span>
      </div>
      {#if view.notice}<p class="mt-2 text-xs text-warn">{view.notice}</p>{/if}
      <form class="mt-3 flex flex-col items-start gap-2 rounded-lg border border-border p-3" aria-label="자료 더하기" onsubmit={(e) => { e.preventDefault(); if (ref.trim() && !busy) void add(); }}>
        <label class="flex w-full flex-col gap-1">논문의 DOI나 arXiv 번호, 책의 ISBN<input class="field min-h-9" bind:value={ref} maxlength="300" autocomplete="off" /></label>
        <label class="flex w-full flex-col gap-1">읽은 요지 (선택. AI에게 보냅니다)<textarea class="field py-2" rows="2" bind:value={note} maxlength="2000"></textarea></label>
        <p class="text-xs text-muted-foreground">책은 초록이 없어서 요지를 적어야 AI가 읽습니다.</p>
        <button type="submit" class="btn btn-outline" disabled={!!busy || !ref.trim()}>{busy === 'add' ? '있는 자료인지 확인하는 중…' : '더하기'}</button>
      </form>
      <ul class="mt-2" aria-label="모은 자료">
        {#each view.papers as p (p.id)}
          <li class="py-1.5"><a class="text-foreground underline" href={p.url} target="_blank" rel="noreferrer">{p.title}</a> {@render facts([p.venue, p.published, KIND[p.kind], p.byUser && '내가 더함', p.read && '읽음'])}{#if p.note}<p class="text-muted-foreground">메모: {p.note}</p>{/if}</li>
        {/each}
      </ul>
      {#if view.total > view.papers.length}<p class="text-xs text-muted-foreground">먼저 읽을 {view.papers.length}개만 보입니다.</p>{/if}
    </details>
  {:else if !failed}<p class="mt-2 text-muted-foreground">불러오는 중…</p>
  {:else}<button class="btn btn-outline mt-2" onclick={read}>다시 시도</button>{/if}
</section>
