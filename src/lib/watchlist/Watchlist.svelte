<script lang="ts">
  import { onMount } from 'svelte';
  import type { Quote } from '#lib/api/client.ts';
  import type { ChartStore, Security } from '#lib/charts/store.svelte.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import { DASH, native, pct, signClass } from '#lib/format.ts';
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

  const QUOTE_EVERY = 30_000;
  const clock = new Intl.DateTimeFormat('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const at = (iso: string | null | undefined) => (iso ? clock.format(new Date(iso)) : DASH);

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
    const poll = setInterval(() => document.hidden || store.refreshQuotes(), QUOTE_EVERY);
    return () => {
      clearTimeout(timer);
      clearInterval(poll);
    };
  });

  const link = 'link';
  const button = 'btn';
</script>

{#snippet security(s: Security, note: string)}
  <span class="min-w-0 flex-1">
    <button class={link} title="차트 열기" aria-current={sameSecurity(chart.security, s) ? 'true' : undefined} onclick={() => onchart({ market: s.market, code: s.code, name: s.name })}
      >{s.name}</button
    >
    {#if sameSecurity(chart.security, s)}<span class="ml-1 badge text-foreground">차트</span>{/if}
    <span class="block text-xs text-muted-foreground">{s.code === s.name ? '' : s.code} {note}</span>
  </span>
{/snippet}

{#snippet price(q: Quote | undefined)}
  <span class="shrink-0 text-right tabular-nums" title={q ? `체결 ${at(q.tradedAt)} · 전일 정규장 종가 ${native(q.prevClose, q.currency)}` : undefined}>
    <span class="block font-medium text-foreground">{q ? native(q.last, q.currency) + (q.currency === 'KRW' ? '원' : '달러') : DASH}</span>
    {#if q}
      <span class="badge {signClass(q.change) || 'text-muted-foreground'}">
        {q.change == null ? '전일 종가 없음' : `${native(q.change, q.currency, true)} (${pct(q.changeRatePct, true)})`}
      </span>
      <span class="mt-0.5 block text-[11.5px] text-muted-foreground">{at(q.tradedAt)} 체결</span>
    {/if}
  </span>
{/snippet}

<div class="h-full overflow-auto p-3 text-[13px] text-foreground/85">
  <div class="flex items-center gap-2" role="search">
    <label class="field flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-[10px] px-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
      <Icon name="search" size={14} class="text-muted-foreground" />
    <input
      bind:this={input}
      bind:value={query}
      oninput={typed}
      onkeydown={(e) => e.key === 'Escape' && !e.isComposing && clear()}
      aria-label="종목 검색"
      placeholder="종목 이름이나 코드"
      autocomplete="off"
      maxlength="50"
      class="min-w-0 flex-1 bg-transparent text-foreground placeholder:text-muted-foreground focus:outline-none!"
    />
    </label>
    {#if query}<button class={button} onclick={clear}>지우기</button>{/if}
  </div>

  <p role="status" class="mt-1 min-h-4 text-muted-foreground" data-testid="search-status">
    {#if store.searching}
      찾는 중…{#if !store.result}&nbsp;서버를 켠 직후에는 종목 목록을 받느라 10초쯤 걸립니다.{/if}
    {:else if store.result}
      {store.result.total === 0 ? '찾은 종목이 없습니다.' : `${store.result.total}개를 찾았습니다.`}
      {store.result.total > store.result.matches.length ? `앞의 ${store.result.matches.length}개만 보입니다. 더 길게 입력해 보세요.` : ''}
    {/if}
  </p>
  {#if store.searchError}<p role="alert" class="mb-2 text-red-300">검색하지 못했습니다: {store.searchError}</p>{/if}

  {#if store.result?.matches.length}
    <ul class="card mb-4 overflow-hidden" aria-label="검색 결과">
      {#each store.result.matches as m (m.market + m.code)}
        <li class="flex items-center gap-2 border-b border-border px-3 py-1.5 last:border-b-0">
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
      <span class="card mb-2 flex items-center gap-2 px-3 py-1.5">
        <span class="flex-1">{store.removed.name} 종목을 뺐습니다.</span>
        <button class="{button} underline underline-offset-2" onclick={() => store.removed && store.add(store.removed)} disabled={store.busy}>되돌리기</button>
      </span>
    {/if}
  </p>

  {#if store.items?.length}
    <div class="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
      <p class="flex-1" data-testid="quotes-as-of">
        {store.quotesAsOf ? `현재가 ${at(store.quotesAsOf)} 조회 · 30초마다 갱신` : store.quoting ? '현재가를 받는 중…' : ''}
      </p>
      <button class={button} onclick={() => store.refreshQuotes()} disabled={store.quoting}>현재가 새로 받기</button>
    </div>
    {#if store.quoteError}
      <p role="alert" class="mb-1 text-red-300">현재가를 받지 못했습니다{store.quotesAsOf ? '. 아래는 이전 값입니다' : ''}: {store.quoteError}</p>
    {/if}
    <ul aria-label="관심종목">
      {#each store.items as w (w.market + w.code)}
        <li class="flex items-center gap-2 rounded-[10px] px-2 py-2 transition-colors duration-[120ms] hover:bg-muted/40 {sameSecurity(chart.security, w) ? 'bg-muted/60' : ''}">
          {@render security(w, `· ${MARKET[w.market]}`)}
          {@render price(store.quote(w))}
          <button class={button} aria-label="{w.name} 빼기" onclick={() => store.remove(w)} disabled={store.busy} title="빼기"><Icon name="close" size={14} /></button>
        </li>
      {/each}
    </ul>
  {:else if store.items}
    <p class="py-6 text-center text-muted-foreground">아직 관심종목이 없습니다. 위에서 종목을 찾아 추가하세요.</p>
  {:else if store.error}
    <button class={button} onclick={() => store.open()} disabled={store.busy}>다시 시도</button>
  {:else}
    <p class="text-muted-foreground">불러오는 중…</p>
  {/if}
</div>
