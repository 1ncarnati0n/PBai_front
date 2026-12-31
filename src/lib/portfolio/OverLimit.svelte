<script lang="ts">
  import type { Portfolio } from '#lib/api/client.ts';
  import { pct } from '#lib/format.ts';

  // Beside an asset that is past its limit already, wherever buying more of it may be worked out.
  let { data, id }: { data: Portfolio; id: string } = $props();
  const breach = $derived(data.concentration.breaches.find((b) => b.underlying === id));
</script>

{#if breach}<span class="badge text-warn">지금 한도 {pct(breach.limitPct)} 초과</span>{/if}
