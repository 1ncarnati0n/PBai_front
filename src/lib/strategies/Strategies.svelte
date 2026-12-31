<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { Api, BacktestData, Candidate, StrategiesView, StrategyCard } from '#lib/api/client.ts';
  import { SHORT } from '#lib/backtest/draft.ts';
  import { day, krw } from '#lib/format.ts';
  import { OFFLINE, problemText } from '#lib/portfolio/store.svelte.ts';
  import type { Drafts } from '#lib/workspace/drafts.svelte.ts';
  import { keepFocus } from '#lib/ui/focus.ts';
  import CardForm from './CardForm.svelte';
  import { blankCard } from './draft.ts';
  import NoteForm from './NoteForm.svelte';
  import Research from './Research.svelte';
  import Strategy from './Strategy.svelte';

  let { api, drafts, onbacktest }: { api: Api; drafts: Drafts; onbacktest: () => void } = $props();
  let view = $state.raw<StrategiesView | null>(null);
  let data = $state.raw<BacktestData | null>(null);
  let failed = $state('');
  let busy = $state(false);
  let root: HTMLElement;
  let research = $state<Research>();
  let opener = $state<HTMLButtonElement>();
  let reverting = $state(false);
  let note = $state('');

  const current = $derived(view?.items.find((s) => s.id === view?.current));
  const previous = $derived(view?.items.find((s) => s.id === view?.previous));
  const over = (s: string) => s === 'failed' || s === 'dropped' || s === 'former';
  const live = $derived(view?.items.filter((s) => !over(s.state)) ?? []);
  const past = $derived(view?.items.filter((s) => over(s.state)) ?? []);

  type Answer<T> = { data?: T; error?: { detail?: string; title?: string }; response: Response };
  /** The status when it did not work: 0 when nothing answered, null when it did. */
  async function ask<T>(request: () => Promise<Answer<T>>, take: (v: T) => void): Promise<number | null> {
    busy = true;
    failed = '';
    try {
      const { data, error, response } = await request();
      if (data) take(data);
      else failed = problemText(error, response);
      return data ? null : response.status;
    } catch {
      failed = OFFLINE;
      return 0;
    } finally {
      busy = false;
    }
  }
  const take = (v: StrategiesView) => (view = v);
  const at = (id: string) => ({ params: { path: { id } } });
  const read = () => ask(() => api.GET('/api/v1/strategies'), take);

  async function write(candidate?: Candidate) {
    if ((await ask(() => api.GET('/api/v1/backtest-data'), (v) => (data = v))) !== null || !data) return;
    drafts.strategy ??= blankCard(data.defaults, candidate);
  }
  async function putAway() {
    drafts.strategy = null;
    await tick();
    opener?.focus();
  }
  async function register(card: StrategyCard) {
    if ((await ask(() => api.POST('/api/v1/strategies', { body: card }), take)) !== null) return;
    void putAway();
    if (card.candidateId) void research?.read(); // says that it is registered
  }
  async function approve(id: string, a: { sharePct: string; note: string; confirmed: boolean }): Promise<string> {
    const status = await ask(() => api.POST('/api/v1/strategies/{id}/approve', { ...at(id), body: { ...a, current: view!.current } }), take);
    if (status !== 428) return '';
    const text = failed.replace(/^[^:]*: /, '');
    failed = '';
    return text;
  }
  async function revert() {
    if ((await ask(() => api.POST('/api/v1/strategies/revert', { body: { current: view!.current, note } }), take)) === null) {
      reverting = false;
      note = '';
    }
  }

  onMount(async () => {
    await read();
    if (drafts.strategy) await write(); // left open when the panel was closed
  });
</script>

<div bind:this={root} class="@container h-full overflow-y-auto p-4 text-[13px]">
  <p class="mb-3 text-muted-foreground">전략을 결과를 보기 전에 적어 두고, 백테스트와 모의 운용을 거친 뒤 쓸지 직접 정합니다. 주문은 하지 않습니다.</p>
  {#if failed}
    <!-- Stays in sight: the button pressed may be far down. -->
    <p role="alert" class="card sticky top-0 z-10 mb-3 px-3 py-2 text-danger">{failed}</p>
    {#if !view}<button class="btn btn-outline mb-3" onclick={read}>다시 시도</button>{/if}
  {/if}

  {#if view}
    <section class="card mb-3 px-4 py-3" aria-labelledby="in-use" data-testid="strategy-in-use">
      <h2 id="in-use" class="font-medium text-foreground">지금 쓰는 전략</h2>
      {#if current?.use}
        {const use = $derived(current.use)}
        <p class="mt-1">
          <strong class="font-medium text-foreground">{current.card.name}</strong> · 증권 계좌의 {use.sharePct}%{#if use.amountKrw}{' '}(약 {krw(use.amountKrw)}원){/if}
        </p>
        <ul class="mt-2 tabular-nums">
          {#each use.lines as l (l.asset)}<li class="py-0.5">{SHORT[l.asset]} <span class="text-foreground">{l.pct}%</span>{#if l.amountKrw}{' '}· 약 {krw(l.amountKrw)}원{/if}</li>{/each}
        </ul>
        {#if use.decision.state !== 'allowed'}<p class="mt-1 text-xs whitespace-pre-line text-warn">{use.decision.reason}</p>{/if}
        {#if use.over}<p class="notice mt-2">투자 원칙의 적극적 투자 최대 비중 {view.satelliteMaxPct}%를 넘습니다. 투자 원칙을 낮춘 뒤 아직 줄이지 않았습니다.</p>{/if}
        <p class="mt-2 text-xs text-muted-foreground">월말에 들고 있을 것이 바뀌면 알림으로 알립니다. 보유의 목표 비중은 바꾸지 않으므로, 맞추려면 직접 고치세요.</p>
        {#if reverting}
          <NoteForm label="되돌리기" action="되돌리기" bind:note {busy} onsave={() => keepFocus(root, revert(), '[data-revert]')} oncancel={() => keepFocus(root, (reverting = false), '[data-revert]')}>
            <p>{previous ? `전에 쓰던 '${previous.card.name}'(으)로 바로 돌아갑니다.` : '아무 전략도 쓰지 않는 상태로 돌아갑니다.'} 계산이나 자료에 결함이 있을 때 씁니다.</p>
          </NoteForm>
        {:else}<button class="btn btn-outline mt-3" data-revert disabled={busy} onclick={() => keepFocus(root, (reverting = true), '[data-testid="strategy-in-use"] textarea')}>되돌리기</button>{/if}
      {:else}
        <p class="mt-1 text-muted-foreground">없습니다. 투자 원칙과 목표 비중만으로 운용합니다.</p>
      {/if}
      {#if view.nextDecision}<p class="mt-2 text-xs text-muted-foreground">다음에 바꿀지 정하는 날은 {day(view.nextDecision)}입니다. 결함을 고치는 전략은 그 전에도 됩니다.</p>{/if}
    </section>

    {#if view.notice}<p class="notice mb-3" role="status">{view.notice}</p>{/if}

    {#if drafts.strategy && data}
      {#if data.assets.length}<CardForm {data} bind:card={drafts.strategy} {busy} onsave={register} oncancel={putAway} />
      {:else}
        <section class="card mb-3 px-4 py-3">
          <p class="mb-2">과거 자료가 있어야 전략을 적을 수 있습니다. 백테스트 화면에서 먼저 내려받으세요.</p>
          <button class="btn btn-primary" onclick={() => { drafts.strategy = null; onbacktest(); }}>백테스트 열기</button>
        </section>
      {/if}
    {:else}
      <button bind:this={opener} class="btn {view.items.length ? 'btn-outline' : 'btn-primary'} mb-3" disabled={busy} onclick={() => write()}>새 전략 적기</button>
    {/if}

    {#snippet list(items: StrategiesView['items'])}
      {#each items as s (s.id)}
        <Strategy
          item={s}
          most={view!.satelliteMaxPct}
          {busy}
          ontest={() => ask(() => api.POST('/api/v1/strategies/{id}/test', at(s.id)), take)}
          onpaper={() => ask(() => api.POST('/api/v1/strategies/{id}/paper', at(s.id)), take)}
          ondrop={async (note) => (await ask(() => api.POST('/api/v1/strategies/{id}/drop', { ...at(s.id), body: { note } }), take)) === null}
          onapprove={(a) => approve(s.id, a)}
        />
      {/each}
    {/snippet}
    {@render list(live)}
    <!-- Kept while a card is written: the search goes on, and its sources can be read again. -->
    <Research bind:this={research} {api} blocked={busy || !!drafts.strategy} onuse={write} />
    {#if past.length}
      <details>
        <summary class="mb-2 min-h-6 cursor-pointer">지난 전략 {past.length}</summary>
        {@render list(past)}
      </details>
    {/if}
  {:else if !failed}
    <p class="text-muted-foreground">불러오는 중…</p>
  {/if}
</div>
