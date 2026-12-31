<script lang="ts">
  import Dropdown from '#lib/ui/Dropdown.svelte';
  import { onMount, tick } from 'svelte';
  import type { Quote, WatchItem } from '#lib/api/client.ts';
  import type { ChartStore, Security } from '#lib/charts/store.svelte.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import { DASH, money, native, pct, signClass, when } from '#lib/format.ts';
  import SecurityMark from './SecurityMark.svelte';
  import Spark from './Spark.svelte';
  import { rowId, Steps } from './steps.svelte.ts';
  import { arrange, sameSecurity, sections, WatchlistStore, type Order } from './store.svelte.ts';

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
  const at = (iso: string | null | undefined) => (iso ? when(iso) : DASH);

  const ORDER_KEY = 'pbai.watch-order';
  const ORDERS: Record<Order, string> = { mine: '내 순서', name: '이름순', up: '많이 오른 순', down: '많이 내린 순' };
  const choices = (Object.keys(ORDERS) as Order[]).map((id) => ({ id, label: ORDERS[id] }));
  const savedOrder = localStorage.getItem(ORDER_KEY) ?? '';
  let order = $state<Order>(Object.hasOwn(ORDERS, savedOrder) ? (savedOrder as Order) : 'mine');
  const shown = $derived(sections(store.items ?? [], store.groups).map((g) => ({ ...g, items: arrange(g.items, order, store.quote) })));
  const flat = $derived(shown.flatMap((g) => g.items));
  const movable = $derived(order === 'mine' && flat.length + store.groups.length > 1);
  const touch = matchMedia('(pointer: coarse)').matches; // no dragging there: a button at the end of each row instead of the grip
  let dragged = $state.raw<WatchItem | null>(null);
  let over = $state(''); // group and place, or the group alone over its header

  const spot = (group: string, to: number) => `${group}/${to}`;
  function drop(e: DragEvent, group: string, to: number) {
    e.preventDefault();
    if (dragged) store.place(dragged, group, to);
    dragged = null;
    over = '';
  }
  /** Moves one place; past the end of a group, into the next one. */
  async function move(w: WatchItem, by: number, group: number, at: number) {
    const inside = at + by >= 0 && at + by < shown[group]!.items.length;
    const to = shown[inside ? group : group + by];
    if (to) await store.place(w, to.name, inside ? at + by : by > 0 ? 0 : to.items.length);
  }
  async function nudge(e: KeyboardEvent, w: WatchItem, group: number, at: number) {
    const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!by || e.altKey) return;
    e.preventDefault();
    await move(w, by, group, at);
    await tick();
    steps.row(w)?.querySelector<HTMLElement>('[data-move]')?.focus(); // the row may be a new one, in another list
  }
  // The row whose buttons for moving are out, for whoever has neither the keys nor the dragging.
  let moving = $state('');
  const toggleMoving = (w: WatchItem) => (moving = moving === rowId(w) ? '' : rowId(w));
  const inRow = (w: WatchItem, what: string) => `[data-row="${CSS.escape(rowId(w))}"] ${what}`;
  const step = (w: WatchItem, by: number, group: number, at: number) =>
    steps.keep(move(w, by, group, at), inRow(w, `[data-by="${by}"]:enabled`), inRow(w, '[data-move]'));
  const regroup = (w: WatchItem, name: string) =>
    steps.keep(store.place(w, name, shown.find((g) => g.name === name)!.items.length), inRow(w, '[data-move]'));

  let root: HTMLElement;
  const prefix = $props.id();
  const steps = new Steps({ root: () => root, items: () => flat, chart: () => chart, onchart: (s) => onchart(s) });

  const inGroup = (name: string, what: string) => `[data-group="${CSS.escape(name)}"] ${what}:not(:disabled)`;
  const remove = (w: WatchItem) => steps.keep(store.remove(w), '[data-undo]', '[data-name]');
  const dropGroup = (name: string) => steps.keep(store.dropGroup(name), '[data-undo]');
  const moveGroup = (name: string, to: number, what: string) => steps.keep(store.moveGroup(name, to), inGroup(name, what), inGroup(name, 'button'));
  function undo() {
    if (store.removed) steps.keep(store.undo(), `[data-row="${CSS.escape(rowId(store.removed))}"] [data-name]`);
    else if (store.dropped) steps.keep(store.undoGroup(), inGroup(store.dropped.name, 'button'));
  }

  // The group being named: null for none, '' for a new one.
  let naming = $state<string | null>(null);
  let draft = $state('');
  function rename(group: string) {
    [naming, draft] = [group, group];
  }
  async function named(e: SubmitEvent) {
    e.preventDefault();
    const name = draft.trim();
    if (!name || naming === null) return;
    if (name === naming || (await (naming ? store.renameGroup(naming, name) : store.addGroup(name)))) unname(name);
  }
  function unname(group = naming) {
    const made = naming === '';
    naming = null;
    steps.keep(null, made ? '[data-make]' : inGroup(group ?? '', '[data-edit]'));
  }
  const focused = (el: HTMLInputElement) => el.select();

  let query = $state('');
  let input: HTMLInputElement;
  let timer: ReturnType<typeof setTimeout> | undefined;

  let asked = ''; // what the results are of: Enter must not open one of the search before
  function typed() {
    clearTimeout(timer);
    timer = setTimeout(() => store.search((asked = query)), 200);
  }
  function key(e: KeyboardEvent) {
    if (e.isComposing) return;
    const first = asked === query && !store.searching ? store.result?.matches[0] : undefined;
    if (e.key === 'Escape') clear();
    else if (e.key === 'ArrowDown' && first) root.querySelector<HTMLElement>('[data-found] button')?.focus();
    else if (e.key === 'Enter' && first) onchart({ market: first.market, code: first.code, name: first.name });
  }
  function clear() {
    clearTimeout(timer);
    query = '';
    store.search('');
    input.focus();
  }

  onMount(() => {
    store.open();
    const poll = setInterval(() => document.hidden || (store.refreshQuotes(), store.readRecents()), QUOTE_EVERY);
    return () => {
      clearTimeout(timer);
      store.search(''); // the box is empty when the list comes back
      steps.stop();
      clearInterval(poll);
    };
  });

  const link = 'link font-medium no-underline';
  const button = 'btn';
</script>

<svelte:window onkeydown={(e) => steps.anywhere(e)} />

{#snippet security(s: Security, note: string)}
  <span class="@max-[16rem]:hidden"><SecurityMark security={s} /></span>
  <span class="min-w-0 flex-1 [overflow-wrap:anywhere]">
    <button class="{link} max-w-full text-left" title="차트 열기" aria-current={sameSecurity(chart.security, s) ? 'true' : undefined} onclick={() => onchart({ market: s.market, code: s.code, name: s.name })}
      >{s.name}</button
    >
    {#if sameSecurity(chart.security, s)}<span class="ml-1 badge text-foreground">차트</span>{/if}
    <span class="block text-xs text-muted-foreground">{s.code === s.name ? '' : s.code} {note}</span>
  </span>
{/snippet}

{#snippet groupName()}
  <form class="mt-3 flex items-center gap-1" onsubmit={named}>
    <input class="field min-h-8 min-w-0 flex-1 px-2" aria-label="묶음 이름" placeholder="묶음 이름" maxlength="30" autocomplete="off" bind:value={draft} {@attach focused} onkeydown={(e) => e.key === 'Escape' && !e.isComposing && unname()} />
    <button class="btn" disabled={store.busy || !draft.trim()}>저장</button>
    <button class="btn" type="button" onclick={() => unname()}>취소</button>
  </form>
{/snippet}

<div bind:this={root} class="@container h-full overflow-auto bg-surface p-2 text-[13px] text-foreground [scrollbar-width:thin]">
  <div class="mx-1 mt-1 flex items-center gap-2" role="search">
    <div class="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-[10px] bg-muted px-3 text-muted-foreground focus-within:text-accent focus-within:ring-2 focus-within:ring-ring">
      <label class="flex min-w-0 flex-1 items-center gap-2">
        <Icon name="search" size={16} />
        <input
          bind:this={input}
          bind:value={query}
          oninput={typed}
          onkeydown={key}
          aria-label="종목 검색"
          placeholder="종목명 또는 코드 검색"
          autocomplete="off"
          maxlength="50"
          class="min-w-0 flex-1 bg-transparent text-foreground placeholder:text-muted-foreground focus:outline-none!"
        />
      </label>
      {#if query}<button class="btn -mr-2 px-1.5 text-muted-foreground hover:text-foreground" aria-label="검색어 지우기" title="검색어 지우기 (Esc)" onclick={clear}><Icon name="close" /></button>{/if}
    </div>
  </div>

  <p role="status" class="my-2 text-xs text-muted-foreground empty:hidden" data-testid="search-status">
    {#if store.searching}
      찾는 중…{#if !store.result}&nbsp;서버를 켠 직후에는 종목 목록을 받느라 10초쯤 걸립니다.{/if}
    {:else if store.result}
      {store.result.total === 0 ? '찾은 종목이 없습니다.' : `${store.result.total}개를 찾았습니다.`}
      {store.result.total > store.result.matches.length ? `앞의 ${store.result.matches.length}개만 보입니다. 더 길게 입력해 보세요.` : ''}
    {/if}
  </p>
  {#if store.searchError}<p role="alert" class="mb-2 text-danger">검색하지 못했습니다: {store.searchError}</p>{/if}

  {#if store.result?.matches.length}
    <ul class="mb-3 overflow-hidden rounded-xl border border-border bg-card" aria-label="검색 결과" data-found>
      {#each store.result.matches as m (m.market + m.code)}
        <li class="flex items-center gap-2 border-b border-border px-3 py-2 last:border-b-0 hover:bg-muted/40">
          {@render security(m, `· ${m.exchange} · ${KIND[m.kind] ?? m.kind}`)}
          <!-- Added, it stays where the focus is, and says so. -->
          <button class="btn btn-toggle px-2 text-xs {store.has(m) ? '' : 'text-accent'}" aria-label="{m.name} {store.has(m) ? '추가됨' : '추가'}" aria-disabled={store.has(m)} onclick={() => store.has(m) || store.add(m)} disabled={store.busy || !store.items}
            ><Icon name={store.has(m) ? 'check' : 'plus'} size={13} />{store.has(m) ? '추가됨' : '추가'}</button
          >
        </li>
      {/each}
    </ul>
  {/if}

  {#if store.items?.length}
    <div class="mx-1 my-1.5 flex items-center gap-1 text-xs text-muted-foreground">
      <p class="min-w-0 flex-1 truncate pl-1 text-[11.5px] tabular-nums" data-testid="quotes-as-of" title="현재가 {at(store.quotesAsOf)} · 30초마다 갱신">
        {#if store.quotesAsOf}<span class="@max-[17.5rem]:hidden">{at(store.quotesAsOf)}</span><span class="@[17.5rem]:hidden">{at(store.quotesAsOf).slice(-5)}</span> 기준<span class="sr-only"> · 30초마다 갱신</span>{:else if store.quoting}현재가를 받는 중…{/if}
      </p>
      <Dropdown
        label="정렬"
        icon="sort"
        align="end"
        class="text-muted-foreground @max-[15rem]:[&>span]:sr-only"
        options={choices}
        value={order}
        onchange={(key) => {
          order = key;
          localStorage.setItem(ORDER_KEY, key);
        }}
      />
      <span aria-hidden="true" class="h-3.5 w-px bg-border"></span>
      <button class="btn w-7 rounded-md px-0" aria-label="현재가 새로 받기" title="현재가 새로 받기" onclick={() => store.refreshQuotes()} disabled={store.quoting}><Icon name="refresh" size={14} class={store.quoting ? 'motion-safe:animate-spin' : ''} /></button>
    </div>
    {#if store.quoteError}
      <p role="alert" class="mb-1 text-danger">현재가를 받지 못했습니다{store.quotesAsOf ? '. 아래는 이전 값입니다' : ''}: {store.quoteError}</p>
    {/if}
    {#each shown as g, n (g.name)}
      {#if store.groups.length}
        {#if naming === g.name && g.name}
          {@render groupName()}
        {:else}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div
            class="mt-3 flex min-h-7 items-center gap-1 rounded-[10px] px-2 text-xs {dragged && over === g.name ? 'outline-2 outline-ring' : ''}"
            data-group={g.name}
            ondragover={(e) => dragged && (e.preventDefault(), (over = g.name))}
            ondrop={(e) => drop(e, g.name, g.items.length)}
          >
            <h4 class="min-w-0 flex-1 truncate font-medium text-foreground" title={g.name}>{g.name || '묶음 없음'} <span class="font-normal text-muted-foreground tabular-nums">{g.items.length}</span></h4>
            {#if g.name}
              <button class="btn px-1.5" aria-label="{g.name} 묶음 위로" title="묶음 위로" data-up onclick={() => moveGroup(g.name, n - 2, '[data-up]')} disabled={store.busy || n === 1}><Icon name="up" size={12} /></button>
              <button class="btn px-1.5" aria-label="{g.name} 묶음 아래로" title="묶음 아래로" data-down onclick={() => moveGroup(g.name, n, '[data-down]')} disabled={store.busy || n === store.groups.length}><Icon name="down" size={12} /></button>
              <button class="btn px-1.5" aria-label="{g.name} 묶음 이름 바꾸기" title="이름 바꾸기" data-edit onclick={() => rename(g.name)} disabled={store.busy}><Icon name="edit" size={12} /></button>
              <button class="btn px-1.5" aria-label="{g.name} 묶음 없애기" title="묶음 없애기 (종목은 남습니다)" onclick={() => dropGroup(g.name)} disabled={store.busy}><Icon name="close" size={12} /></button>
            {/if}
          </div>
        {/if}
      {/if}
      <ul aria-label={store.groups.length ? g.name || '묶음 없음' : '관심종목'}>
        {#each g.items as w, i (w.market + w.code)}
          <li
            data-row={rowId(w)}
            class="flex flex-wrap items-center {touch ? 'gap-1' : 'gap-2'} rounded-xl py-2 pr-1 pl-2 @max-[14rem]:gap-1 @max-[14rem]:px-0 transition-colors duration-[120ms] {sameSecurity(steps.current, w) ? 'bg-muted ring-1 ring-input ring-inset' : 'hover:bg-muted'} {dragged && over === spot(g.name, i) ? 'outline-2 outline-ring' : ''}"
            ondragover={(e) => dragged && (e.preventDefault(), (over = spot(g.name, i)))}
            ondrop={(e) => drop(e, g.name, i)}
          >
            {#if movable && !touch}
              <button
                data-move
                class="group/grip relative shrink-0 @max-[14rem]:h-8 @max-[14rem]:w-4 cursor-grab! rounded-[11px] active:cursor-grabbing!"
                draggable="true"
                aria-label="{w.name} 순서 바꾸기. 위 · 아래 화살표로 옮깁니다."
                aria-expanded={moving === rowId(w)}
                title={store.groups.length ? '끌거나 눌러서 순서나 묶음 바꾸기' : '끌거나 눌러서 순서 바꾸기'}
                onclick={() => toggleMoving(w)}
                ondragstart={(e) => {
                  dragged = w;
                  const line = e.currentTarget.closest('li');
                  if (line) e.dataTransfer?.setDragImage(line, 10, 20);
                }}
                ondragend={() => ((dragged = null), (over = ''))}
                onkeydown={(e) => nudge(e, w, n, i)}
              >
                <SecurityMark security={w} />
                <span class="absolute inset-0 flex items-center justify-center rounded-lg bg-muted text-muted-foreground opacity-0 group-hover/grip:opacity-100 group-focus-visible/grip:opacity-100 @max-[14rem]:bg-transparent @max-[14rem]:opacity-100">
                  <Icon name="grip" size={19} />
                </span>
              </button>
            {/if}
            {const q = $derived(store.quote(w))}
            <button
              class="flex min-w-0 flex-1 items-center gap-2 rounded-md py-0.5 text-left tabular-nums @max-[14rem]:gap-1 @max-[14rem]:text-xs @max-[10rem]:flex-col @max-[10rem]:items-stretch"
              data-name
              aria-label={w.name}
              aria-describedby="{prefix}-code-{rowId(w)} {prefix}-price-{rowId(w)}"
              title="{w.name} · 차트 열기{q ? ` · 체결 ${at(q.tradedAt)} · 전일 정규장 종가 ${money(q.prevClose, q.currency)}` : ''}"
              onkeydown={(e) => e.altKey || steps.go(e, w)}
              aria-current={sameSecurity(chart.security, w) ? 'true' : undefined}
              onclick={() => onchart({ market: w.market, code: w.code, name: w.name })}
            >
              {#if !movable || touch}<span class="shrink-0"><SecurityMark security={w} /></span>{/if}
              <span class="min-w-0 flex-1">
                <span class="block truncate font-medium">{w.name}</span>
                <span id="{prefix}-code-{rowId(w)}" class="block truncate text-[11.5px] text-muted-foreground">{w.code === w.name ? '' : w.code}<span class="@max-2xs:hidden">{w.code === w.name ? '' : ' · '}{MARKET[w.market]}</span></span>
              </span>
              <Spark view={store.recent(w)?.view} failed={store.recent(w)?.view === null} tight={touch && movable} />
              <span id="{prefix}-price-{rowId(w)}" class="shrink-0 text-right @[17.5rem]:min-w-[74px] @max-[10rem]:text-left">
                <span class="block font-medium">{q ? money(q.last, q.currency) : DASH}</span>
                {#if q}
                  <span class="block text-xs whitespace-nowrap {signClass(q.change) || 'text-muted-foreground'}">
                    {#if q.change == null}전일 종가 없음{:else}<span class="@max-[26rem]:hidden">{native(q.change, q.currency, true)} (</span>{pct(q.changeRatePct, true)}<span class="@max-[26rem]:hidden">)</span>{/if}
                  </span>
                  <span class="block text-[11.5px] text-muted-foreground @max-[26rem]:hidden">{at(q.tradedAt)} 체결</span>
                {/if}
              </span>
            </button>
            {#if movable && touch}
              <button class="flex h-9 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground/75" aria-label="{w.name} 옮기기" aria-expanded={moving === rowId(w)} data-move onclick={() => toggleMoving(w)}><Icon name="grip" size={16} /></button>
            {/if}
            <button class="flex h-9 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground/75 transition-colors hover:text-danger focus-visible:text-danger" aria-label="{w.name} 빼기" onclick={() => remove(w)} disabled={store.busy} title="관심종목에서 빼기"><Icon name="watchlist" size={16} class="fill-current stroke-none" /></button>
            {#if moving === rowId(w) && movable}
              <div class="flex basis-full flex-wrap items-center gap-1" role="group" aria-label="{w.name} 옮기기">
                <button class="btn btn-outline px-2 text-xs" data-by="-1" onclick={() => step(w, -1, n, i)} disabled={store.busy || (n === 0 && i === 0)}><Icon name="up" size={12} />위로</button>
                <button class="btn btn-outline px-2 text-xs" data-by="1" onclick={() => step(w, 1, n, i)} disabled={store.busy || (n === shown.length - 1 && i === g.items.length - 1)}><Icon name="down" size={12} />아래로</button>
                {#if store.groups.length}
                  <Dropdown label="{w.name} 묶음" class="border border-border" options={shown.map((s) => ({ id: s.name, label: s.name || '묶음 없음' }))} value={g.name} onchange={(name) => regroup(w, name)} disabled={store.busy} />
                {/if}
              </div>
            {/if}
          </li>
        {:else}
          {#if g.name}<li class="px-2 py-1 text-xs text-muted-foreground">{touch ? '종목 오른쪽의 점 여섯 개를 눌러' : '종목 아이콘을 끌어 묶음 제목에 놓거나, 눌러서'} 이 묶음을 고르세요.</li>{/if}
        {/each}
      </ul>
    {/each}
    {#if naming === ''}
      {@render groupName()}
    {:else}
      <button class="btn mt-1 min-h-11 w-full justify-start gap-2 rounded-xl px-2 text-muted-foreground hover:text-foreground" data-make onclick={() => rename('')} disabled={store.busy}>
        <span class="flex size-8 items-center justify-center rounded-[11px] bg-muted text-accent"><Icon name="plus" /></span>묶음 만들기
      </button>
    {/if}
    <details class="group mt-3 border-t border-border px-2 pt-2 text-xs leading-5 text-muted-foreground">
      <summary class="flex min-h-8 items-center justify-between hover:text-foreground">
        단축키와 사용법 <Icon name="fold" size={14} class="group-open:rotate-180" />
      </summary>
      <div class="space-y-1.5 pt-1">
        <p class="flex flex-wrap items-center justify-between gap-1">종목 이동 <span><kbd>↑</kbd> <kbd>↓</kbd></span></p>
        <p class="flex flex-wrap items-center justify-between gap-1">검색한 첫 종목 열기 <kbd>Enter</kbd></p>
        <p class="flex flex-wrap items-center justify-between gap-1">다른 패널에서 이동 <span><kbd>Alt(⌥)</kbd> + <kbd>↑</kbd> <kbd>↓</kbd></span></p>
        <p>시세는 30초마다 갱신됩니다. 작은 차트는 최근 3개월 종가입니다.</p>
        <p>{order !== 'mine' ? '순서나 묶음을 바꾸려면 정렬에서 ‘내 순서’를 선택하세요.' : touch ? '종목 오른쪽의 점 여섯 개를 누르면 순서나 묶음을 바꿀 수 있습니다.' : '종목 아이콘을 끌거나 눌러서 순서나 묶음을 바꿀 수 있습니다. 아이콘에서 ↑ ↓를 눌러도 됩니다.'}</p>
      </div>
    </details>

  {:else if store.items}
    {#if !query}
      <div class="flex flex-col items-center gap-2 px-1 py-12 text-center">
        <span class="mb-1 rounded-full bg-accent/10 p-3 text-accent"><Icon name="watchlist" size={22} /></span>
        <p class="font-semibold text-foreground">아직 관심종목이 없습니다.</p>
        <p class="text-xs leading-5 text-muted-foreground">종목을 추가하면 현재가와<br />최근 3개월 흐름을 볼 수 있습니다.</p>
        <button class="btn mt-2 bg-selected text-xs text-accent" onclick={() => input.focus()}><Icon name="plus" size={14} />관심종목 추가</button>
      </div>
    {/if}
  {:else if store.error}
    <button class={button} onclick={() => store.open()} disabled={store.busy}>다시 시도</button>
  {:else}
    <p class="text-muted-foreground">불러오는 중…</p>
  {/if}

  <!-- At the foot of the panel, not of the list, so it is seen from anywhere in a long one. -->
  <div class="sticky bottom-0 z-10 mt-2">
    {#if store.error}<p role="alert" class="card bg-popover! px-3 py-1.5 text-danger">관심종목을 처리하지 못했습니다: {store.error}</p>{/if}
    <p role="status">
      {#if store.removed}
        <span class="card flex items-center gap-2 bg-popover! px-3 py-1.5">
          <span class="flex-1">{store.removed.name} 종목을 뺐습니다.</span>
          <button class="{button} underline underline-offset-2" data-undo onclick={undo} disabled={store.busy}>되돌리기</button>
        </span>
      {:else if store.dropped}
        <span class="card flex items-center gap-2 bg-popover! px-3 py-1.5">
          <span class="flex-1">‘{store.dropped.name}’ 묶음을 없앴습니다. 종목은 그대로 있습니다.</span>
          <button class="{button} underline underline-offset-2" data-undo onclick={undo} disabled={store.busy}>되돌리기</button>
        </span>
      {/if}
    </p>
  </div>
</div>
