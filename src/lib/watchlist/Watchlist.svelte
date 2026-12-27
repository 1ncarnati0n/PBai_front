<script lang="ts">
  import Dropdown from '#lib/ui/Dropdown.svelte';
  import { onMount, tick } from 'svelte';
  import type { Quote, WatchItem } from '#lib/api/client.ts';
  import type { ChartStore, Security } from '#lib/charts/store.svelte.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import { DASH, money, native, pct, signClass } from '#lib/format.ts';
  import SecurityMark from './SecurityMark.svelte';
  import Spark from './Spark.svelte';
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
  const clock = new Intl.DateTimeFormat('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const at = (iso: string | null | undefined) => (iso ? clock.format(new Date(iso)) : DASH);

  const ORDER_KEY = 'pbai.watch-order';
  const ORDERS: Record<Order, string> = { mine: '내 순서', name: '이름순', up: '많이 오른 순', down: '많이 내린 순' };
  const choices = (Object.keys(ORDERS) as Order[]).map((id) => ({ id, label: ORDERS[id] }));
  const savedOrder = localStorage.getItem(ORDER_KEY) ?? '';
  let order = $state<Order>(Object.hasOwn(ORDERS, savedOrder) ? (savedOrder as Order) : 'mine');
  const shown = $derived(sections(store.items ?? [], store.groups).map((g) => ({ ...g, items: arrange(g.items, order, store.quote) })));
  const flat = $derived(shown.flatMap((g) => g.items));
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
  async function nudge(e: KeyboardEvent, w: WatchItem, group: number, at: number) {
    const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!by || e.altKey) return;
    e.preventDefault();
    const inside = at + by >= 0 && at + by < shown[group]!.items.length;
    const to = shown[inside ? group : group + by];
    if (!to) return;
    await store.place(w, to.name, inside ? at + by : by > 0 ? 0 : to.items.length);
    await tick();
    row(w)?.querySelector<HTMLElement>('[draggable]')?.focus(); // the row may be a new one, in another list
  }

  let root: HTMLElement;
  const prefix = $props.id();
  const id = (s: Pick<Security, 'market' | 'code'>) => `${s.market}:${s.code}`;
  const row = (s: Security) => root.querySelector<HTMLElement>(`[data-row="${CSS.escape(id(s))}"]`);

  // The security gone to by key. Its chart opens once the keys rest, so passing by does not download it.
  let going = $state.raw<WatchItem | null>(null);
  let opening: ReturnType<typeof setTimeout> | undefined;
  const current = $derived(going ?? chart.security);

  function go(e: KeyboardEvent, from: Security | null) {
    const at = flat.findIndex((w) => sameSecurity(w, from));
    const to = { ArrowUp: at < 0 ? flat.length - 1 : at - 1, ArrowDown: at + 1, Home: 0, End: flat.length - 1 }[e.key];
    if (to === undefined || !flat.length) return;
    e.preventDefault();
    const w = flat[to];
    if (!w) return;
    const inside = root.contains(document.activeElement);
    const focus = () => inside && row(w)?.querySelector<HTMLElement>('[data-name]')?.focus();
    focus();
    row(w)?.scrollIntoView({ block: 'nearest' });
    going = w;
    clearTimeout(opening);
    opening = setTimeout(() => {
      going = null;
      onchart({ market: w.market, code: w.code, name: w.name });
      focus(); // opening the panel can take it
    }, 150);
  }
  /** Alt with an arrow works from anywhere, a chart in full view too, but not while typing or in a window. */
  function anywhere(e: KeyboardEvent) {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    if ((e.target as HTMLElement).closest?.('input, textarea, select, dialog, [popover], [popovertarget]')) return;
    go(e, current);
  }

  /** Runs an action whose button goes away or is off meanwhile, then gives the lost focus to where work goes on. */
  async function keep(action: unknown, ...places: string[]) {
    await action;
    await tick();
    if (document.activeElement && document.activeElement !== document.body) return;
    for (const place of places) {
      const el = root.querySelector<HTMLElement>(place);
      if (el) return el.focus();
    }
  }
  const inGroup = (name: string, what: string) => `[data-group="${CSS.escape(name)}"] ${what}:not(:disabled)`;
  const remove = (w: WatchItem) => keep(store.remove(w), '[data-undo]', '[data-name]');
  const dropGroup = (name: string) => keep(store.dropGroup(name), '[data-undo]');
  const moveGroup = (name: string, to: number, what: string) => keep(store.moveGroup(name, to), inGroup(name, what), inGroup(name, 'button'));
  function undo() {
    if (store.removed) keep(store.undo(), `[data-row="${CSS.escape(id(store.removed))}"] [data-name]`);
    else if (store.dropped) keep(store.undoGroup(), inGroup(store.dropped.name, 'button'));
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
    keep(null, made ? '[data-make]' : inGroup(group ?? '', '[data-edit]'));
  }
  const focused = (el: HTMLInputElement) => el.select();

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
    const poll = setInterval(() => document.hidden || (store.refreshQuotes(), store.readRecents()), QUOTE_EVERY);
    return () => {
      clearTimeout(timer);
      clearTimeout(opening);
      clearInterval(poll);
    };
  });

  const link = 'link font-medium no-underline';
  const button = 'btn';
</script>

<svelte:window onkeydown={anywhere} />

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
          onkeydown={(e) => e.key === 'Escape' && !e.isComposing && clear()}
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
    <ul class="mb-3 overflow-hidden rounded-xl border border-border bg-card" aria-label="검색 결과">
      {#each store.result.matches as m (m.market + m.code)}
        <li class="flex items-center gap-2 border-b border-border px-3 py-2 last:border-b-0 hover:bg-muted/40">
          {@render security(m, `· ${m.exchange} · ${KIND[m.kind] ?? m.kind}`)}
          <button class="btn btn-toggle px-2 text-xs enabled:text-accent" aria-label="{m.name} {store.has(m) ? '추가됨' : '추가'}" onclick={() => store.add(m)} disabled={store.has(m) || store.busy || !store.items}
            ><Icon name={store.has(m) ? 'check' : 'plus'} size={13} />{store.has(m) ? '추가됨' : '추가'}</button
          >
        </li>
      {/each}
    </ul>
  {/if}

  {#if store.items?.length}
    <div class="mx-1 my-1.5 flex items-center gap-1 text-xs text-muted-foreground">
      <p class="min-w-0 flex-1 truncate pl-1 text-[11.5px] tabular-nums" data-testid="quotes-as-of" title="현재가 {at(store.quotesAsOf)} · 30초마다 갱신">
        {#if store.quotesAsOf}<span class="@max-[14rem]:hidden">{at(store.quotesAsOf)}</span><span class="@[14rem]:hidden">{at(store.quotesAsOf).slice(-5)}</span> 기준<span class="sr-only"> · 30초마다 갱신</span>{:else if store.quoting}현재가를 받는 중…{/if}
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
            data-row={id(w)}
            class="flex items-center gap-2 rounded-xl py-2 pr-1 pl-2 @max-[14rem]:gap-1 @max-[14rem]:px-0 transition-colors duration-[120ms] {sameSecurity(current, w) ? 'bg-selected' : 'hover:bg-muted'} {dragged && over === spot(g.name, i) ? 'outline-2 outline-ring' : ''}"
            ondragover={(e) => dragged && (e.preventDefault(), (over = spot(g.name, i)))}
            ondrop={(e) => drop(e, g.name, i)}
          >
            {#if order === 'mine' && flat.length + store.groups.length > 1}
              <button
                class="group/grip relative shrink-0 @max-[14rem]:h-8 @max-[14rem]:w-4 cursor-grab! rounded-[11px] active:cursor-grabbing!"
                draggable="true"
                aria-label="{w.name} 순서 바꾸기. 위 · 아래 화살표로 옮깁니다."
                title={store.groups.length ? '끌어서 순서나 묶음 바꾸기' : '끌어서 순서 바꾸기'}
                ondragstart={(e) => {
                  dragged = w;
                  const line = e.currentTarget.closest('li');
                  if (line) e.dataTransfer?.setDragImage(line, 10, 20);
                }}
                ondragend={() => ((dragged = null), (over = ''))}
                onkeydown={(e) => nudge(e, w, n, i)}
              >
                <SecurityMark security={w} />
                <span class="absolute inset-0 flex items-center justify-center rounded-[11px] bg-muted text-muted-foreground opacity-0 group-hover/grip:opacity-100 group-focus-visible/grip:opacity-100 @max-[14rem]:bg-transparent @max-[14rem]:opacity-100">
                  <Icon name="grip" size={19} />
                </span>
              </button>
            {:else}
              <SecurityMark security={w} />
            {/if}
            {const q = $derived(store.quote(w))}
            <button
              class="flex min-w-0 flex-1 items-center gap-2 rounded-md py-0.5 text-left tabular-nums @max-[14rem]:gap-1 @max-[14rem]:text-xs @max-[10rem]:flex-col @max-[10rem]:items-stretch"
              data-name
              aria-label={w.name}
              aria-describedby="{prefix}-code-{id(w)} {prefix}-price-{id(w)}"
              title="{w.name} · 차트 열기{q ? ` · 체결 ${at(q.tradedAt)} · 전일 정규장 종가 ${money(q.prevClose, q.currency)}` : ''}"
              onkeydown={(e) => e.altKey || go(e, w)}
              aria-current={sameSecurity(chart.security, w) ? 'true' : undefined}
              onclick={() => onchart({ market: w.market, code: w.code, name: w.name })}
            >
              <span class="min-w-0 flex-1">
                <span class="block truncate font-medium">{w.name}</span>
                <span id="{prefix}-code-{id(w)}" class="block truncate text-[11.5px] text-muted-foreground">{w.code === w.name ? '' : w.code}<span class="@max-2xs:hidden">{w.code === w.name ? '' : ' · '}{MARKET[w.market]}</span></span>
              </span>
              <Spark view={store.recent(w)?.view} failed={store.recent(w)?.view === null} />
              <span id="{prefix}-price-{id(w)}" class="shrink-0 text-right @[17.5rem]:min-w-[74px] @max-[10rem]:text-left">
                <span class="block font-medium">{q ? money(q.last, q.currency) : DASH}</span>
                {#if q}
                  <span class="block text-xs whitespace-nowrap {signClass(q.change) || 'text-muted-foreground'}">
                    {#if q.change == null}전일 종가 없음{:else}<span class="@max-sm:hidden">{native(q.change, q.currency, true)} (</span>{pct(q.changeRatePct, true)}<span class="@max-sm:hidden">)</span>{/if}
                  </span>
                  <span class="block text-[11.5px] text-muted-foreground @max-sm:hidden">{at(q.tradedAt)} 체결</span>
                {/if}
              </span>
            </button>
            <button class="flex h-9 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground/55 transition-colors hover:text-danger focus-visible:text-danger" aria-label="{w.name} 빼기" onclick={() => remove(w)} disabled={store.busy} title="관심종목에서 빼기"><Icon name="watchlist" size={16} class="fill-current stroke-none" /></button>
          </li>
        {:else}
          {#if g.name}<li class="px-2 py-1 text-xs text-muted-foreground">종목 아이콘을 끌어 묶음 제목에 놓으세요.</li>{/if}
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
        <p class="flex flex-wrap items-center justify-between gap-1">다른 패널에서 이동 <span><kbd>Alt(⌥)</kbd> + <kbd>↑</kbd> <kbd>↓</kbd></span></p>
        <p>시세는 30초마다 갱신됩니다. 작은 차트는 최근 3개월 종가입니다.</p>
        <p>{order === 'mine' ? '종목 아이콘을 끌어 순서나 묶음을 바꿀 수 있습니다.' : '순서나 묶음을 바꾸려면 정렬에서 ‘내 순서’를 선택하세요.'}</p>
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
