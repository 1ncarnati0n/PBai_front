<script lang="ts" module>
  export type Part = { id: string; label: string; pct: string | null; color: string };
</script>

<script lang="ts">
  // Parts of a whole. The widths are the backend's percentages as they came; the same
  // figures stand in text beside the bar, so it is hidden from screen readers.
  let { parts }: { parts: Part[] } = $props();
</script>

<div class="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
  {#each parts as p (p.id)}
    {#if p.pct != null && /[1-9]/.test(p.pct)}
      <div class="min-w-0.5 rounded-[3px] transition-[flex-grow] duration-[280ms] ease-out" style:flex="{p.pct} 0 0" style:background={p.color} title="{p.label} {p.pct}%"></div>
    {/if}
  {/each}
</div>
