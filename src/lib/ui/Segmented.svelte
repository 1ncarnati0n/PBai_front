<script lang="ts" generics="Id extends string">
  // One choice out of a few, with a thumb that slides to it.
  let { options, label, value = $bindable() }: { options: readonly { id: Id; label: string }[]; label: string; value: Id } = $props();
  const at = $derived(options.findIndex((o) => o.id === value));
</script>

<div role="group" aria-label={label} class="relative inline-grid auto-cols-fr grid-flow-col rounded-[10px] bg-muted p-0.5">
  <span
    aria-hidden="true"
    class="absolute inset-y-0.5 left-0.5 rounded-lg border border-border bg-popover transition-transform duration-[180ms] ease-out"
    style:width="calc((100% - 4px) / {options.length})"
    style:transform="translateX({at * 100}%)"
  ></span>
  {#each options as o (o.id)}
    <button
      class="relative min-h-7 rounded-lg px-3 font-medium whitespace-nowrap transition-colors duration-[120ms] {o.id === value ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}"
      aria-pressed={o.id === value}
      onclick={() => (value = o.id)}>{o.label}</button
    >
  {/each}
</div>
