<script lang="ts">
  import type { ChartStore, Security } from '#lib/charts/store.svelte.ts';
  import type { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import Segmented from '#lib/ui/Segmented.svelte';
  import HoldingList from './HoldingList.svelte';
  import type { WatchlistStore } from './store.svelte.ts';
  import Watchlist from './Watchlist.svelte';

  // One panel for both lists: a layout saved before would not hold a panel of its own for the holdings.
  let { store, portfolio, chart, onchart }: { store: WatchlistStore; portfolio: PortfolioStore; chart: ChartStore; onchart: (s: Security) => void } = $props();
  const KEY = 'pbai.left-list';
  const LISTS = [{ id: 'watched', label: '관심' }, { id: 'held', label: '보유' }] as const;
  let list = $state<(typeof LISTS)[number]['id']>(localStorage.getItem(KEY) === 'held' ? 'held' : 'watched');
  $effect(() => localStorage.setItem(KEY, list));
</script>

<div class="flex h-full flex-col bg-surface text-[13px]">
  <div class="grid px-3 pt-3 pb-1"><Segmented label="목록" options={LISTS} bind:value={list} /></div>
  <div class="min-h-0 flex-1">
    {#if list === 'held'}<HoldingList store={portfolio} {chart} {onchart} />{:else}<Watchlist {store} {chart} {onchart} />{/if}
  </div>
</div>
