<script lang="ts" generics="Id extends string">
  import Icon, { type IconName } from './Icon.svelte';

  // One choice out of a few, with a thumb that slides to it. With an icon, the label is its name and tooltip.
  let { options, label, value = $bindable() }: { options: readonly { id: Id; label: string; icon?: IconName }[]; label: string; value: Id } = $props();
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
      type="button"
      class="relative min-h-7 rounded-lg {o.icon ? 'px-2' : options.length > 5 ? 'px-1.5 @md:px-3' : 'px-3'} font-medium whitespace-nowrap transition-colors duration-[120ms] {o.id === value ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}"
      aria-pressed={o.id === value}
      aria-label={o.icon && o.label}
      title={o.icon && o.label}
      onclick={() => (value = o.id)}
      >{#if o.icon}<Icon name={o.icon} size={14} />{:else}{o.label}{/if}</button
    >
  {/each}
</div>
