<script lang="ts" module>
  // Resolve locally so the browser never sends a watchlist to a logo service.
  // ETFs share the mark of their issuer or fund family.
  const marks: Record<string, string> = {
    'KR:005930': 'samsung.png',
    'KR:005935': 'samsung.png',
    'KR:000660': 'sk-hynix.png',
    'KR:035420': 'naver.png',
    'KR:360750': 'mirae-asset.ico',
    'KR:379810': 'samsung-etf.png',
    'KR:069500': 'samsung-etf.png',
    'US:AAPL': 'apple.png',
    'US:MSFT': 'microsoft.ico',
    'US:NVDA': 'nvidia.ico',
    'US:VOO': 'vanguard.ico',
    'US:VEA': 'vanguard.ico',
    'US:VTI': 'vanguard.ico',
    'US:QQQM': 'invesco.png',
    'US:SPY': 'ssga.gif',
    'US:BIL': 'ssga.gif',
    'US:IEF': 'ishares.ico'
  };
</script>

<script lang="ts">
  import type { Security } from '#lib/charts/store.svelte.ts';
  import Icon from '#lib/ui/Icon.svelte';

  let { security }: { security: Security } = $props();
  const file = $derived(marks[`${security.market}:${security.code}`]);
  const fullBleed = $derived(file === 'samsung.png' || file === 'samsung-etf.png' || file === 'naver.png' || file === 'apple.png');
  let failed = $state<string>();
</script>

<span aria-hidden="true" class="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-muted text-muted-foreground @max-[14rem]:hidden">
  {#if file && file !== failed}
    <img
      src="/logos/{file}" alt="" width="32" height="32" draggable="false"
      class="size-full bg-white object-contain {fullBleed ? '' : 'p-1'}"
      onerror={() => (failed = file)}
    />
  {:else}
    <Icon name="chart" size={18} />
  {/if}
</span>
