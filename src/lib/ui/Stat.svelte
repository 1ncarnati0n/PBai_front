<script lang="ts">
  import type { Snippet } from 'svelte';

  // A figure on a card: label, value, and what belongs with it.
  let { label, aside, children }: { label: string; aside?: Snippet; children: Snippet } = $props();
</script>

<section class="card flex min-w-0 flex-col gap-1 px-4 py-3">
  <header class="flex min-h-6 items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
    <h3>{label}</h3>
    {@render aside?.()}
  </header>
  {@render children()}
</section>
