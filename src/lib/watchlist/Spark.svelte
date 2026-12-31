<script lang="ts">
  import type { Recent } from '#lib/api/client.ts';
  import { pct, signClass } from '#lib/format.ts';

  // `tight`: another button on the row leaves the name less room.
  let { view, failed, tight = false }: { view: Recent | null | undefined; failed: boolean; tight?: boolean } = $props();

  const [W, H] = [40, 20];
  const path = $derived.by(() => {
    const v = view?.closes.map(Number) ?? []; // only to place the points
    if (v.length < 2) return '';
    const [low, high] = [Math.min(...v), Math.max(...v)];
    return v.map((c, i) => `${i ? 'L' : 'M'}${(1 + (i * (W - 2)) / (v.length - 1)).toFixed(1)} ${(high === low ? H / 2 : 2 + ((high - c) * (H - 4)) / (high - low)).toFixed(1)}`).join('');
  });
  const label = $derived(view ? `${view.from} ~ ${view.to} 종가 ${pct(view.returnPct, true)}` : failed ? '추이를 받지 못했습니다' : '');
</script>

<!-- Empty until read, and as wide, so the row does not move. -->
<span class="w-10 shrink-0 text-center text-muted-foreground {tight ? '@max-[21.5rem]:hidden' : '@max-[17.5rem]:hidden'}" title={label}>
  {#if path}
    <svg class={signClass(view?.returnPct) || 'text-muted-foreground'} width={W} height={H} viewBox="0 0 {W} {H}" role="img" aria-label={label}
      ><path d={path} fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" /></svg
    >
  {:else if failed}<span role="img" aria-label={label}>–</span>{/if}
</span>
