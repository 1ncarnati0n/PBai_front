<script lang="ts">
  import { onMount } from 'svelte';
  import type { Portfolio } from '#lib/api/client.ts';
  import type { ChartStore, Security } from '#lib/charts/store.svelte.ts';
  import { krw, pct, qty, signClass, when } from '#lib/format.ts';
  import AccountError from '#lib/portfolio/AccountError.svelte';
  import type { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import SecurityMark from './SecurityMark.svelte';
  import { rowId, Steps } from './steps.svelte.ts';
  import { sameSecurity } from './store.svelte.ts';

  // The holdings as the account was last read, not at live prices: a row and the total must be of one moment.
  let { store, chart, onchart }: { store: PortfolioStore; chart: ChartStore; onchart: (s: Security) => void } = $props();
  type Holding = Portfolio['holdings'][number];

  const data = $derived(store.data);
  const hidden = $derived(data?.hidden.holdings ?? []);
  const KEY = 'pbai.hidden-folded';
  let folded = $state(localStorage.getItem(KEY) === '1');
  function fold() {
    folded = !folded;
    localStorage.setItem(KEY, folded ? '1' : '0');
  }

  let root: HTMLElement;
  const prefix = $props.id();
  const steps = new Steps({ root: () => root, items: () => [...(data?.holdings ?? []), ...(folded ? [] : hidden)], chart: () => chart, onchart: (s) => onchart(s) });

  let gone = $state.raw<Holding | null>(null); // the last one hidden, to take back
  let failed = $state('');
  async function set(h: Holding, off: boolean) {
    failed = off ? await store.hide(h.market, h.code) : await store.include(h.market, h.code);
    if (!failed) gone = off ? h : null;
  }
  const hide = (h: Holding) => steps.keep(set(h, true), '[data-undo]');
  const include = (h: Holding) => steps.keep(set(h, false), `[data-row="${CSS.escape(rowId(h))}"] [data-name]`);

  /** Opens a row's menu with the pointer just inside it: a Mac asks with the button still down, and letting go outside would close it. */
  function ask(e: MouseEvent & { currentTarget: HTMLElement }) {
    e.preventDefault();
    const menu = e.currentTarget.querySelector<HTMLElement>('[popover]')!;
    menu.showPopover();
    menu.style.left = `${Math.min(e.clientX - 4, innerWidth - menu.offsetWidth - 8)}px`;
    menu.style.top = `${Math.min(e.clientY - 4, innerHeight - menu.offsetHeight - 8)}px`;
  }

  onMount(() => {
    store.open();
    return () => steps.stop();
  });
</script>

<svelte:window onkeydown={(e) => steps.anywhere(e)} />

{#snippet row(h: Holding, off: boolean)}
  {const label = $derived(`${h.name} ${off ? '다시 포함' : '숨기기'}`)}
  {const turn = () => (off ? include(h) : hide(h))}
  <li
    data-row={rowId(h)}
    oncontextmenu={ask}
    class="relative flex items-center gap-2 rounded-xl p-2 @max-[14rem]:gap-1 @max-[14rem]:pr-1 @max-[14rem]:pl-0 transition-colors duration-[120ms] {sameSecurity(steps.current, h) ? 'bg-muted ring-1 ring-input ring-inset' : 'hover:bg-muted'}"
  >
    <button
      class="flex min-w-0 flex-1 items-center gap-2 rounded-md py-0.5 text-left tabular-nums @max-[14rem]:gap-1 @max-[14rem]:text-xs @max-[10rem]:flex-col @max-[10rem]:items-stretch {off ? 'text-muted-foreground' : ''}"
      data-name
      aria-label={h.name}
      aria-describedby="{prefix}-{rowId(h)}-size {prefix}-{rowId(h)}-value"
      title="{h.name} · 차트 열기"
      onkeydown={(e) => e.altKey || steps.go(e, h)}
      aria-current={sameSecurity(chart.security, h) ? 'true' : undefined}
      onclick={() => onchart({ market: h.market, code: h.code, name: h.name })}
    >
      <span class="shrink-0 {off ? 'opacity-50 grayscale' : ''}"><SecurityMark security={h} /></span>
      <span class="min-w-0 flex-1">
        <span class="block truncate font-medium">{h.name}</span>
        <span id="{prefix}-{rowId(h)}-size" class="block truncate text-[11.5px] text-muted-foreground"
          >{#if h.quantity === '0'}지금 없음{:else}{qty(h.quantity)}주{off ? '' : ` · ${pct(h.portfolioWeightPct)}`}{/if}</span
        >
      </span>
      {#if h.quantity !== '0'}
        <span id="{prefix}-{rowId(h)}-value" class="shrink-0 text-right @max-[10rem]:text-left">
          <span class="block font-medium">{krw(h.evaluationKrw)}원</span>
          <span class="block text-xs whitespace-nowrap {off ? '' : signClass(h.profitLossKrw) || 'text-muted-foreground'}"
            ><span class="sr-only">손익 </span><span class="@max-xs:hidden">{krw(h.profitLossKrw, true)} (</span>{pct(h.profitLossRatePct, true)}<span class="@max-xs:hidden">)</span></span
          >
        </span>
      {/if}
    </button>
    <!-- Always on a hidden row. On the others a mouse has the menu; a touch screen and a Mac keyboard cannot open it, so there the eye stays, for the keyboard only while focused. -->
    <button
      class="-mr-1 flex h-9 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground/75 transition-colors hover:text-foreground focus-visible:text-foreground disabled:opacity-55 {off ? '' : 'pointer-fine:not-focus-visible:sr-only'}"
      aria-label={label}
      title={off ? '자산 계산에 다시 포함' : '숨기고 자산 계산에서 빼기'}
      disabled={store.busy}
      onclick={turn}><Icon name={off ? 'hidden' : 'eye'} /></button
    >
    <!-- With the name: the rows can move while it is open, and it would read as another's. -->
    <div popover="auto" class="m-0 w-max max-w-[calc(100vw-1rem)] rounded-md border border-foreground/30 bg-popover p-1 text-foreground">
      <!-- svelte-ignore a11y_autofocus -- where the keyboard goes when this opens -->
      <button
        class="min-h-8 rounded-sm px-2 text-left hover:bg-muted disabled:opacity-50"
        autofocus
        disabled={store.busy}
        onclick={(e) => {
          e.currentTarget.parentElement!.hidePopover();
          turn();
        }}>{label}</button
      >
    </div>
  </li>
{/snippet}

<div bind:this={root} class="@container h-full overflow-auto bg-surface p-2 text-[13px] text-foreground [scrollbar-width:thin]">
  <AccountError {store} />
  {#if data}
    <div class="mx-1 mb-1.5 flex items-end gap-1 pl-1">
      <div class="min-w-0 flex-1 tabular-nums">
        <p class="text-xs text-muted-foreground">총자산{data.quality.totalsComplete ? '' : ' · 부분 합계'}{hidden.length ? ' · 숨긴 종목 제외' : ''}</p>
        <p class="text-lg font-semibold tracking-tight" data-testid="held-total">{krw(data.totalKrw)}원</p>
        <p class="text-[11.5px] text-muted-foreground">{when(data.asOf)} 기준</p>
      </div>
      <button class="btn w-7 rounded-md px-0" aria-label="계좌 새로 받기" title="계좌 새로 받기" onclick={() => store.capture()} disabled={store.busy}><Icon name="refresh" size={14} class={store.busy ? 'motion-safe:animate-spin' : ''} /></button>
    </div>
    <ul aria-label="보유 종목">
      {#each data.holdings as h (h.market + h.code)}{@render row(h, false)}{:else}<li class="px-2 py-4 text-muted-foreground">{hidden.length ? '모든 종목을 숨겼습니다.' : '보유 종목이 없습니다.'}</li>{/each}
    </ul>
    {#if hidden.length}
      <div class="mt-3 border-t border-border pt-2 pb-1 text-xs">
        <h4>
          <button class="flex min-h-8 w-full items-center gap-1 rounded-md px-2 text-left font-medium hover:bg-muted" aria-expanded={!folded} aria-controls="{prefix}-hidden" onclick={fold}
            >숨긴 종목 <span class="font-normal text-muted-foreground tabular-nums">{hidden.length}</span><Icon name="fold" size={14} class="text-muted-foreground {folded ? '' : 'rotate-180'}" />{#if !folded}<span class="ml-auto tabular-nums" data-testid="hidden-total">{krw(data.hidden.totalKrw)}원</span>{/if}</button
          >
        </h4>
        {#if !folded}<p class="mt-0.5 px-2 text-muted-foreground">총자산, 비중, 목표, 성과에서 뺐습니다.</p>{/if}
      </div>
      <ul id="{prefix}-hidden" aria-label="숨긴 종목" hidden={folded}>
        {#each hidden as h (h.market + h.code)}{@render row(h, true)}{/each}
      </ul>
    {:else if data.holdings.length}
      <p class="mt-3 flex items-start gap-1.5 border-t border-border px-2 pt-3 text-xs leading-5 text-muted-foreground">
        <Icon name="eye" size={14} class="mt-[3px] pointer-fine:hidden" />
        <span><span class="pointer-fine:hidden">눈 아이콘을 눌러</span><span class="hidden pointer-fine:inline">종목을 우클릭해</span> 숨기면 총자산, 비중, 목표, 성과에서 빠집니다. 언제든 다시 포함할 수 있습니다.</span>
      </p>
    {/if}
  {:else if !store.error}
    <p class="px-2 text-muted-foreground">불러오는 중…</p>
  {/if}

  <!-- At the foot of the panel, not of the list, so it is seen from anywhere in a long one. -->
  <div class="sticky bottom-0 z-10 mt-2">
    {#if failed}<p role="alert" class="card bg-popover! px-3 py-1.5 text-danger">바꾸지 못했습니다: {failed}</p>{/if}
    <p role="status">
      {#if gone}
        <span class="card flex items-center gap-2 bg-popover! px-3 py-1.5">
          <span class="flex-1">{gone.name} 종목을 숨기고 계산에서 뺐습니다.</span>
          <button class="btn underline underline-offset-2" data-undo onclick={() => gone && include(gone)}>되돌리기</button>
        </span>
      {/if}
    </p>
  </div>
</div>
