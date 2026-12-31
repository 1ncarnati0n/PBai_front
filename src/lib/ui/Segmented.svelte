<script lang="ts" generics="Id extends string">
  import { moveChoice } from './choices.ts';
  import Icon, { type IconName } from './Icon.svelte';

  // One choice out of a few, with a thumb that slides to it. With an icon, the label is its name and tooltip.
  let { options, label, value = $bindable() }: { options: readonly { id: Id; label: string; icon?: IconName }[]; label: string; value: Id } = $props();
  const at = $derived(options.findIndex((o) => o.id === value));
  const full = $derived(options.length > 5 || options.some((o) => o.label.length > 8)); // needs the room in a narrow panel
</script>

<div role="group" aria-label={label} class="relative inline-grid auto-cols-fr grid-flow-col rounded-[9px] bg-muted/70 p-0.5 ring-1 ring-border ring-inset">
  <span
    aria-hidden="true"
    class="absolute inset-y-0.5 left-0.5 rounded-[7px] border border-input bg-popover shadow-sm transition-transform duration-[180ms] ease-out"
    hidden={at < 0}
    style:width="calc((100% - 4px) / {options.length})"
    style:transform="translateX({at * 100}%)"
  ></span>
  {#each options as o (o.id)}
    <button
      type="button"
      class="relative inline-flex min-h-7 items-center justify-center rounded-[7px] {o.icon ? 'px-2' : full ? 'px-1.5 @lg:px-3' : 'px-3'} py-1 leading-tight font-medium break-keep transition-colors duration-[120ms] {o.id === value ? 'font-semibold text-accent' : 'text-muted-foreground hover:text-foreground'}"
      aria-pressed={o.id === value}
      aria-label={o.icon && o.label}
      title={o.icon && o.label}
      tabindex={o.id === value || (at < 0 && o === options[0]) ? 0 : -1}
      onkeydown={(e) => moveChoice(e, 'horizontal')}
      onclick={() => (value = o.id)}
      >{#if o.icon}<Icon name={o.icon} size={14} />{:else}{o.label}{/if}</button
    >
  {/each}
</div>
