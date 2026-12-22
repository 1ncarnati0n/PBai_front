<script lang="ts">
  import { onMount } from 'svelte';
  import type { ChartStore, Security } from '#lib/charts/store.svelte.ts';
  import { sameSecurity, WatchlistStore } from './store.svelte.ts';

  let { store, chart, onchart }: { store: WatchlistStore; chart: ChartStore; onchart: (s: Security) => void } = $props();

  const KIND: Record<string, string> = {
    STOCK: '주식',
    FOREIGN_STOCK: '외국 주식',
    DEPOSITARY_RECEIPT: '예탁증서',
    INFRASTRUCTURE_FUND: '인프라 펀드',
    REIT: '리츠',
    FOREIGN_ETF: '외국 ETF',
    STOCK_WARRANTS: '신주인수권'
  };
  const MARKET: Record<Security['market'], string> = { KR: '국내', US: '미국' };

  let query = $state('');
  let input: HTMLInputElement;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function typed() {
    clearTimeout(timer);
    timer = setTimeout(() => store.search(query), 200);
  }
  function clear() {
    clearTimeout(timer);
    query = '';
    store.search('');
    input.focus();
  }

  onMount(() => {
    store.open();
    return () => clearTimeout(timer);
  });

  const link = 'min-h-6 rounded text-left text-zinc-100 underline decoration-zinc-600 underline-offset-2 hover:decoration-zinc-100';
  const button = 'min-h-6 shrink-0 rounded px-2 text-zinc-200 hover:bg-zinc-700 disabled:opacity-60 disabled:hover:bg-transparent';
</script>

{#snippet security(s: Security, note: string)}
  <span class="min-w-0 flex-1">
    <button class={link} title="차트 열기" aria-current={sameSecurity(chart.security, s) ? 'true' : undefined} onclick={() => onchart({ market: s.market, code: s.code, name: s.name })}
      >{s.name}</button
    >
    <span class="ml-1 text-zinc-400">{s.code === s.name ? '' : s.code} {note}</span>
    {#if sameSecurity(chart.security, s)}<span class="ml-1 rounded bg-zinc-700 px-1 text-zinc-100">차트</span>{/if}
  </span>
{/snippet}

<div class="h-full overflow-auto p-3 text-xs text-zinc-300">
  <div class="flex items-center gap-2" role="search">
    <input
      bind:this={input}
      bind:value={query}
      oninput={typed}
      onkeydown={(e) => e.key === 'Escape' && !e.isComposing && clear()}
      aria-label="종목 검색"
      placeholder="종목 이름이나 코드"
      autocomplete="off"
      maxlength="50"
      class="min-w-0 flex-1 rounded border border-zinc-500 bg-zinc-900 px-2 py-1.5 text-zinc-100 placeholder:text-zinc-400 focus:border-zinc-200 focus:outline-none"
    />
    {#if query}<button class={button} onclick={clear}>지우기</button>{/if}
  </div>

  <p role="status" class="mt-1 min-h-4 text-zinc-400" data-testid="search-status">
    {#if store.searching}
      찾는 중…{#if !store.result}&nbsp;서버를 켠 직후에는 종목 목록을 받느라 10초쯤 걸립니다.{/if}
    {:else if store.result}
      {store.result.total === 0 ? '찾은 종목이 없습니다.' : `${store.result.total}개를 찾았습니다.`}
      {store.result.total > store.result.matches.length ? `앞의 ${store.result.matches.length}개만 보입니다. 더 길게 입력해 보세요.` : ''}
    {/if}
  </p>
  {#if store.searchError}<p role="alert" class="mb-2 text-red-300">검색하지 못했습니다: {store.searchError}</p>{/if}

  {#if store.result?.matches.length}
    <ul class="mb-4 rounded border border-zinc-700" aria-label="검색 결과">
      {#each store.result.matches as m (m.market + m.code)}
        <li class="flex items-center gap-2 border-b border-zinc-800 px-2 py-1 last:border-b-0">
          {@render security(m, `· ${m.exchange} · ${KIND[m.kind] ?? m.kind}`)}
          <button class={button} aria-label="{m.name} {store.has(m) ? '추가됨' : '추가'}" onclick={() => store.add(m)} disabled={store.has(m) || store.busy || !store.items}
            >{store.has(m) ? '추가됨' : '추가'}</button
          >
        </li>
      {/each}
    </ul>
  {/if}

  {#if store.error}<p role="alert" class="mb-2 text-red-300">관심종목을 처리하지 못했습니다: {store.error}</p>{/if}
  <p role="status">
    {#if store.removed}
      <span class="mb-2 flex items-center gap-2 rounded bg-zinc-800 px-2 py-1">
        <span class="flex-1">{store.removed.name} 종목을 뺐습니다.</span>
        <button class="{button} underline underline-offset-2" onclick={() => store.removed && store.add(store.removed)} disabled={store.busy}>되돌리기</button>
      </span>
    {/if}
  </p>

  {#if store.items?.length}
    <ul aria-label="관심종목">
      {#each store.items as w (w.market + w.code)}
        <li class="flex items-center gap-2 border-b border-zinc-800 py-1">
          {@render security(w, `· ${MARKET[w.market]}`)}
          <button class={button} aria-label="{w.name} 빼기" onclick={() => store.remove(w)} disabled={store.busy}>빼기</button>
        </li>
      {/each}
    </ul>
  {:else if store.items}
    <p class="py-6 text-center text-zinc-400">아직 관심종목이 없습니다. 위에서 종목을 찾아 추가하세요.</p>
  {:else if store.error}
    <button class={button} onclick={() => store.open()} disabled={store.busy}>다시 시도</button>
  {:else}
    <p class="text-zinc-400">불러오는 중…</p>
  {/if}
</div>
