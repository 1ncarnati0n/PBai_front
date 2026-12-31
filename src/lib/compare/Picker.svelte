<script lang="ts">
  import type { Security } from '#lib/charts/store.svelte.ts';
  import type { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import type { WatchlistStore } from '#lib/watchlist/store.svelte.ts';
  import { MAX, type CompareStore } from './store.svelte.ts';

  // `lists` is this window's own, so a search here leaves the watchlist panel alone.
  let { store, portfolio, lists }: { store: CompareStore; portfolio: PortfolioStore; lists: WatchlistStore } = $props();

  let dialog: HTMLDialogElement;
  let query = $state('');
  let timer: ReturnType<typeof setTimeout> | undefined;
  const full = $derived(store.choice.items.length >= MAX);
  const groups = $derived<[string, Security[]][]>(
    query.trim()
      ? [['검색 결과', lists.result?.matches ?? []]]
      : [
          ['보유 종목', portfolio.data?.holdings ?? []],
          ['관심종목', lists.items ?? []]
        ]
  );

  export function open() {
    query = '';
    lists.search('');
    lists.read();
    portfolio.open();
    dialog.showModal();
  }
  function typed() {
    clearTimeout(timer);
    timer = setTimeout(() => lists.search(query), 200);
  }
</script>

<dialog
  bind:this={dialog}
  aria-label="비교할 종목"
  class="m-auto max-h-[min(640px,90vh)] w-[min(460px,94vw)] flex-col overflow-hidden rounded-[14px] border border-border bg-popover text-[13px] text-foreground/85 backdrop:bg-black/50 open:flex"
  onclick={(e) => e.target === dialog && dialog.close()}
>
  <header class="flex items-center gap-2 border-b border-border px-4 py-2.5">
    <h3 class="flex-1 text-[15px] font-semibold text-foreground">비교할 종목 <span class="text-xs font-normal text-muted-foreground">{store.choice.items.length}/{MAX}</span></h3>
    <button class="btn px-2" aria-label="닫기" onclick={() => dialog.close()}><Icon name="close" size={14} /></button>
  </header>
  <div class="min-h-0 overflow-auto px-4 py-3">
    <label class="field mb-2 flex min-h-9 items-center gap-2 rounded-[10px] px-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
      <Icon name="search" size={14} class="text-muted-foreground" />
      <input bind:value={query} oninput={typed} aria-label="비교할 종목 찾기" placeholder="종목 이름이나 코드" autocomplete="off" maxlength="50" class="min-w-0 flex-1 bg-transparent text-foreground placeholder:text-muted-foreground focus:outline-none!" />
    </label>
    {#if full}<p class="mb-2 text-warn">비교는 한 번에 {MAX}종목까지입니다.</p>{/if}
    {#if lists.searchError || lists.error}<p role="alert" class="mb-2 text-danger">목록을 받지 못했습니다: {lists.searchError || lists.error}</p>{/if}
    <p role="status" class="text-muted-foreground">
      {#if lists.searching}찾는 중…{:else if query.trim() && lists.result?.total === 0}찾은 종목이 없습니다.{/if}
    </p>
    {#each groups as [title, items] (title)}
      {#if items.length}
        <h4 class="mt-2 mb-1 text-xs text-muted-foreground">{title}</h4>
        <ul aria-label={title}>
          {#each items as s (s.market + s.code)}
            <li class="flex items-center gap-3 rounded-[10px] px-2 py-1 hover:bg-muted/40">
              <span class="min-w-0 flex-1 text-foreground">{s.name} <span class="text-xs text-muted-foreground">{s.code}</span></span>
              <button class="btn btn-outline" aria-label="{s.name} 비교에 {store.has(s) ? '추가됨' : '추가'}" aria-disabled={store.has(s) || full} onclick={() => full || store.add(s)}>{store.has(s) ? '추가됨' : '추가'}</button>
            </li>
          {/each}
        </ul>
      {/if}
    {/each}
  </div>
</dialog>
