<script lang="ts">
  import type { Portfolio } from '#lib/api/client.ts';
  import { pct } from '#lib/format.ts';

  let { data }: { data: Portfolio } = $props();
  const c = $derived(data.concentration);
  const gate = $derived(data.gates.ruleWarnings);
</script>

{#if c.state === 'withheld'}
  <p role="status" class="mb-3 rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-amber-100" data-testid="concentration">
    자료가 빠져 한도를 넘었는지 판단하지 않았습니다. {gate.reason}
  </p>
{:else if c.breaches.length || c.unchecked.length}
  <div role="status" class="mb-3 rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-amber-100" data-testid="concentration">
    {#if c.breaches.length}
      <p class="font-medium">
        정해 둔 한도를 넘은 자산 {c.breaches.length}개 {#if gate.state === 'estimated'}<span class="rounded bg-amber-500/20 px-1 text-amber-200">추정</span>{/if}
      </p>
      <ul class="mt-1 list-disc pl-4 tabular-nums">
        {#each c.breaches as b (b.underlying)}
          <li>{b.label}: 노출 {pct(b.grossPct)} · 한도 {pct(b.limitPct)} · {pct(b.overPct)}p 초과</li>
        {/each}
      </ul>
    {/if}
    {#if c.unchecked.length}
      <p class={c.breaches.length ? 'mt-1' : ''}>배수를 몰라 판단하지 못한 자산: {c.unchecked.map((u) => u.label).join(', ')}</p>
    {/if}
  </div>
{/if}
