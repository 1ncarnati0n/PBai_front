<script lang="ts">
  import { onMount } from 'svelte';
  import type { Api, Backtest, BacktestData, Backtests } from '#lib/api/client.ts';
  import { pct } from '#lib/format.ts';
  import { OFFLINE, problemText } from '#lib/portfolio/store.svelte.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import type { Drafts } from '#lib/workspace/drafts.svelte.ts';
  import { describe, toDraft } from './draft.ts';
  import Form from './Form.svelte';
  import Result from './Result.svelte';

  let { api, drafts }: { api: Api; drafts: Drafts } = $props();
  let data = $state.raw<BacktestData | null>(null);
  let list = $state.raw<Backtests | null>(null);
  let shown = $state.raw<Backtest | null>(null);
  let failed = $state('');
  let busy = $state<'' | 'download' | 'run' | 'open'>('');
  let result = $state<HTMLElement>();

  type Answer<T> = { data?: T; error?: { detail?: string; title?: string }; response: Response };
  async function ask<T>(what: typeof busy, request: () => Promise<Answer<T>>): Promise<T | undefined> {
    busy = what;
    failed = '';
    try {
      const { data, error, response } = await request();
      if (!data) failed = problemText(error, response);
      return data;
    } catch {
      failed = OFFLINE;
    } finally {
      busy = '';
    }
  }

  async function read() {
    data = (await ask('open', () => api.GET('/api/v1/backtest-data'))) ?? data;
    if (data) drafts.backtest ??= toDraft(data.defaults);
    if (!failed) list = (await ask('open', () => api.GET('/api/v1/backtests'))) ?? list;
  }
  async function download() {
    data = (await ask('download', () => api.POST('/api/v1/backtest-data/refresh'))) ?? data;
  }
  async function show(v: Backtest | undefined) {
    if (!v) return;
    shown = v;
    await Promise.resolve();
    result?.scrollIntoView({ block: 'start' });
    result?.focus({ preventScroll: true });
  }
  async function run(spec: Backtest['spec']) {
    const v = await ask('run', () => api.POST('/api/v1/backtests', { body: spec }));
    if (!v) return;
    list = (await ask('open', () => api.GET('/api/v1/backtests'))) ?? list;
    await show(v);
  }
  const open = async (id: string) => show(await ask('open', () => api.GET('/api/v1/backtests/{id}', { params: { path: { id } } })));

  onMount(() => void read());
</script>

<div class="@container h-full overflow-y-auto p-4 text-[13px]">
  <p class="mb-3 text-muted-foreground">전략을 과거 자료로 견줍니다. 과거에 좋았던 것이 앞으로도 좋다는 뜻은 아닙니다. 주문은 하지 않습니다.</p>
  {#if failed}
    <!-- Stays in sight: the button pressed may be far down. -->
    <p role="alert" class="card sticky top-0 z-10 mb-3 px-3 py-2 text-danger">{failed}</p>
    {#if !data || !list}<button class="btn btn-outline mb-3" onclick={read}>다시 시도</button>{/if}
  {/if}

  {#if data && !data.assets.length}
    <section class="card mb-3 px-4 py-3">
      <h2 class="font-medium text-foreground">먼저 과거 자료를 내려받으세요</h2>
      <p class="my-2 text-muted-foreground">미국 주식은 1926년, 원/달러 환율은 1981년부터입니다. 계정이 필요 없는 공개 자료이고, 계좌 정보는 보내지 않습니다.</p>
      <button class="btn btn-primary" disabled={!!busy} onclick={download}>{busy === 'download' ? '받는 중… 1분쯤 걸립니다' : '자료 내려받기'}</button>
    </section>
  {:else if data && drafts.backtest}
    <Form {data} bind:draft={drafts.backtest} busy={!!busy} running={busy === 'run'} onrun={run} />
  {:else if !failed}
    <p class="text-muted-foreground">불러오는 중…</p>
  {/if}

  {#if shown}
    <div bind:this={result} tabindex="-1" class="scroll-mt-2 outline-none"><Result view={shown} /></div>
  {/if}

  {#if list?.items.length}
    <section class="card mb-3 px-4 py-3" aria-labelledby="tries-title">
      <h2 id="tries-title" class="font-medium text-foreground">지금까지 돌린 것</h2>
      <p class="mt-1 text-xs text-muted-foreground">
        서로 다른 설정 {list.tries}가지를 해 봤습니다. 여러 번 해 보면 우연히 좋은 결과도 나오므로, 많이 해 볼수록 확신도를 낮춥니다. 지울 수 없습니다.
      </p>
      <ul class="mt-2 divide-y divide-border">
        {#each list.items as item (item.id)}
          <li>
            <button class="flex w-full flex-wrap items-baseline gap-x-3 py-2 text-left hover:text-foreground" aria-current={shown?.id === item.id ? 'true' : undefined} disabled={!!busy} onclick={() => open(item.id)}>
              <span class="min-w-0 flex-1 basis-60 {shown?.id === item.id ? 'font-medium text-foreground' : ''}">{describe(item.spec)}{#if item.mock}<span class="badge ml-2 text-warn">모의 자료</span>{/if}</span>
              <span class="text-xs text-muted-foreground tabular-nums">{item.from.slice(0, 7)} ~ {item.to.slice(0, 7)}</span>
              <span class="tabular-nums">한 해 {pct(item.afterTax.cagrPct, true)} · 낙폭 {pct(item.afterTax.maxDrawdownPct)}</span>
            </button>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if data?.sources.length}
    <details class="mb-3 text-xs text-muted-foreground">
      <summary class="min-h-6 cursor-pointer">자료 출처와 새로 받기</summary>
      <ul class="mt-1 list-disc pl-4">
        {#each data.assets as a (a.id)}<li>{a.label}: {a.note} ({a.from}부터)</li>{/each}
        {#each new Set(data.sources.map((s) => s.source)) as s (s)}<li>출처: {s}</li>{/each}
      </ul>
      <p class="my-2">{data.assets[0]?.to}까지 있습니다. 주식 자료는 한 달쯤 늦게 나옵니다. 새로 받아도 전에 돌린 결과는 그대로 남습니다.</p>
      <button class="btn btn-outline" disabled={!!busy} onclick={download}><Icon name="refresh" size={14} />{busy === 'download' ? '받는 중…' : '자료 새로 받기'}</button>
    </details>
  {/if}
</div>
